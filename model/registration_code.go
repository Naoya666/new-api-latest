package model

import (
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

const AuthFlowPurposeRegistrationTicket = "registration_ticket"

var ErrRegistrationTicketInvalid = errors.New("registration ticket is invalid or unavailable")

// RegistrationCode is a shared admission key, independent of the login provider.
// Zero timestamps mean immediately available / no expiration respectively.
type RegistrationCode struct {
	Id        int    `json:"id" gorm:"primaryKey"`
	Code      string `json:"code" gorm:"type:varchar(64);not null;uniqueIndex"`
	Remark    string `json:"remark" gorm:"type:varchar(255)"`
	Enabled   bool   `json:"enabled" gorm:"not null"`
	MaxUses   int    `json:"max_uses" gorm:"not null"`
	UsedCount int    `json:"used_count" gorm:"not null"`
	StartsAt  int64  `json:"starts_at" gorm:"not null"`
	ExpiresAt int64  `json:"expires_at" gorm:"not null"`
	CreatedAt int64  `json:"created_at" gorm:"autoCreateTime"`
}

type RegistrationCodeUse struct {
	Id        int    `json:"id" gorm:"primaryKey"`
	CodeId    int    `json:"code_id" gorm:"not null;index"`
	UserId    int    `json:"user_id" gorm:"not null;uniqueIndex"`
	Username  string `json:"username" gorm:"type:varchar(64);not null"`
	CreatedAt int64  `json:"created_at" gorm:"autoCreateTime"`
}

// IssueRegistrationTicket does not reserve or spend a use. The opaque proof is
// hashed by AuthFlow and expires independently of the shared code.
func IssueRegistrationTicket(code string) (string, *AuthFlow, error) {
	if !common.RegisterEnabled || !common.RegistrationCodeEnabled || len(code) > 64 {
		return "", nil, ErrRegistrationTicketInvalid
	}
	now := time.Now()
	var registrationCode RegistrationCode
	err := DB.Where("code = ? AND enabled = ? AND used_count < max_uses AND starts_at <= ? AND (expires_at = 0 OR expires_at > ?)", strings.TrimSpace(code), true, now.Unix(), now.Unix()).First(&registrationCode).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return "", nil, ErrRegistrationTicketInvalid
	}
	if err != nil {
		return "", nil, err
	}
	return CreateAuthFlow(AuthFlowCreate{Purpose: AuthFlowPurposeRegistrationTicket, Payload: strconv.Itoa(registrationCode.Id), ExpiresAt: now.Add(10 * time.Minute)})
}

// RegisterWithTicketTx keeps the ticket, shared capacity, account and use record
// atomic. The first operation is a conditional write, including on SQLite.
// Administrative account creation deliberately uses Insert / InsertWithTx.
func (user *User) RegisterWithTicketTx(tx *gorm.DB, inviterID int, ticketID int64) error {
	if !common.RegisterEnabled {
		return ErrRegistrationTicketInvalid
	}
	codeID := 0
	if common.RegistrationCodeEnabled {
		now := time.Now()
		result := tx.Model(&AuthFlow{}).Where("id = ? AND purpose = ? AND consumed_at IS NULL AND expires_at > ?", ticketID, AuthFlowPurposeRegistrationTicket, now).Update("consumed_at", now)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrRegistrationTicketInvalid
		}
		var flow AuthFlow
		if err := tx.First(&flow, ticketID).Error; err != nil {
			return err
		}
		var err error
		codeID, err = strconv.Atoi(flow.Payload)
		if err != nil || codeID <= 0 {
			return ErrRegistrationTicketInvalid
		}
		result = tx.Model(&RegistrationCode{}).Where("id = ? AND enabled = ? AND used_count < max_uses AND starts_at <= ? AND (expires_at = 0 OR expires_at > ?)", codeID, true, now.Unix(), now.Unix()).UpdateColumn("used_count", gorm.Expr("used_count + 1"))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrRegistrationTicketInvalid
		}
	}
	if err := user.InsertWithTx(tx, inviterID); err != nil {
		return err
	}
	if codeID != 0 {
		return tx.Create(&RegistrationCodeUse{CodeId: codeID, UserId: user.Id, Username: user.Username}).Error
	}
	return nil
}

func (user *User) RegisterWithTicket(inviterID int, ticketID int64) error {
	if err := DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, inviterID, ticketID) }); err != nil {
		return err
	}
	user.FinishInsert(inviterID)
	return nil
}

// UpdateRegistrationCode serializes lifecycle changes against consumption. A
// caller cannot reset the counter or lower capacity below already spent uses.
func UpdateRegistrationCode(code *RegistrationCode) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var current RegistrationCode
		if err := lockForUpdate(tx).First(&current, code.Id).Error; err != nil {
			return err
		}
		if code.MaxUses < current.UsedCount {
			return ErrRegistrationTicketInvalid
		}
		result := tx.Model(&RegistrationCode{}).Where("id = ? AND used_count <= ?", code.Id, code.MaxUses).Updates(map[string]any{
			"remark": code.Remark, "enabled": code.Enabled, "max_uses": code.MaxUses, "starts_at": code.StartsAt, "expires_at": code.ExpiresAt,
		})
		return result.Error
	})
}

func DeleteRegistrationCode(id int) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var code RegistrationCode
		if err := lockForUpdate(tx).First(&code, id).Error; err != nil {
			return err
		}
		result := tx.Where("id = ? AND used_count = 0", id).Delete(&RegistrationCode{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrRegistrationTicketInvalid
		}
		return nil
	})
}
