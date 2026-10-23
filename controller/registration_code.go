package controller

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const registrationTicketCookie = "registration_ticket"

func registrationTicketID(c *gin.Context) int64 {
	token, err := c.Cookie(registrationTicketCookie)
	if err != nil {
		return 0
	}
	flow, err := model.GetAuthFlow(token, model.AuthFlowMatch{Purpose: model.AuthFlowPurposeRegistrationTicket})
	if err != nil {
		return 0
	}
	return flow.Id
}

func writeRegistrationTicketError(c *gin.Context) {
	model.RecordAuditLog(c, model.AuditLog{AuthMethod: model.AuditAuthMethodAnonymous, Category: model.AuditCategorySecurity, Action: "registration.ticket_rejected", Content: "Registration ticket rejected", Status: http.StatusOK, Success: false})
	c.JSON(http.StatusOK, gin.H{"success": false, "code": "REGISTRATION_TICKET_INVALID", "message": i18n.T(c, "registration.ticket_invalid")})
}

func VerifyRegistrationCode(c *gin.Context) {
	// Only JSON AJAX requests may establish the browser admission cookie.
	if c.ContentType() != "application/json" || c.GetHeader("Sec-Fetch-Site") == "cross-site" {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"success": false, "message": i18n.T(c, i18n.MsgInvalidParams)})
		return
	}
	var request struct {
		Code string `json:"code"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	// An unsuccessful re-check must not leave a previous ticket active in this browser.
	http.SetCookie(c.Writer, &http.Cookie{Name: registrationTicketCookie, Path: "/api", MaxAge: -1, HttpOnly: true, Secure: common.SessionCookieSecure, SameSite: http.SameSiteLaxMode})
	token, flow, err := model.IssueRegistrationTicket(request.Code)
	if errors.Is(err, model.ErrRegistrationTicketInvalid) {
		writeRegistrationTicketError(c)
		return
	}
	if err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	http.SetCookie(c.Writer, &http.Cookie{Name: registrationTicketCookie, Value: token, Path: "/api", MaxAge: 600, HttpOnly: true, Secure: common.SessionCookieSecure, SameSite: http.SameSiteLaxMode})
	model.RecordAuditLog(c, model.AuditLog{AuthMethod: model.AuditAuthMethodAnonymous, Category: model.AuditCategorySecurity, Action: "registration.ticket_verified", Content: "Registration ticket verified", Status: http.StatusOK, Success: true})
	common.ApiSuccess(c, gin.H{"expires_at": flow.ExpiresAt.Unix()})
}

func GetRegistrationCodes(c *gin.Context) {
	page := common.GetPageQuery(c)
	query := model.DB.Model(&model.RegistrationCode{})
	if keyword := strings.TrimSpace(c.Query("keyword")); keyword != "" {
		query = query.Where("remark LIKE ? OR code = ?", "%"+keyword+"%", keyword)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	codes := make([]model.RegistrationCode, 0)
	if err := query.Order("id DESC").Offset(page.GetStartIdx()).Limit(page.GetPageSize()).Find(&codes).Error; err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	page.SetTotal(int(total))
	page.SetItems(codes)
	common.ApiSuccess(c, page)
}

func GetRegistrationCodeUses(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	page := common.GetPageQuery(c)
	query := model.DB.Model(&model.RegistrationCodeUse{}).Where("code_id = ?", id)
	var total int64
	if err := query.Count(&total).Error; err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	uses := make([]model.RegistrationCodeUse, 0)
	if err := query.Order("id DESC").Offset(page.GetStartIdx()).Limit(page.GetPageSize()).Find(&uses).Error; err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	page.SetTotal(int(total))
	page.SetItems(uses)
	common.ApiSuccess(c, page)
}

func SaveRegistrationCode(c *gin.Context) {
	var request struct {
		Remark    string `json:"remark"`
		Enabled   bool   `json:"enabled"`
		MaxUses   int    `json:"max_uses"`
		StartsAt  int64  `json:"starts_at"`
		ExpiresAt int64  `json:"expires_at"`
		Count     int    `json:"count"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	request.Remark = strings.TrimSpace(request.Remark)
	if utf8.RuneCountInString(request.Remark) > 255 || request.MaxUses < 1 || request.MaxUses > 1000000 || request.StartsAt < 0 || request.ExpiresAt < 0 || request.ExpiresAt > 253402300799 || request.StartsAt > 253402300799 || (request.ExpiresAt != 0 && request.ExpiresAt <= request.StartsAt) {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	code := model.RegistrationCode{Remark: request.Remark, Enabled: request.Enabled, MaxUses: request.MaxUses, StartsAt: request.StartsAt, ExpiresAt: request.ExpiresAt}
	if c.Request.Method == http.MethodPut {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id <= 0 {
			common.ApiErrorI18n(c, i18n.MsgInvalidParams)
			return
		}
		code.Id = id
		if err := model.UpdateRegistrationCode(&code); err != nil {
			if errors.Is(err, model.ErrRegistrationTicketInvalid) {
				common.ApiErrorI18n(c, "registration.capacity_too_low")
				return
			}
			common.ApiErrorI18n(c, i18n.MsgDatabaseError)
			return
		}
		recordManageAudit(c, "registration_code.update", map[string]any{"id": id, "enabled": code.Enabled, "max_uses": code.MaxUses})
		common.ApiSuccess(c, nil)
		return
	}
	if request.Count == 0 {
		request.Count = 1
	}
	if request.Count < 1 || request.Count > 100 {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	codes := make([]model.RegistrationCode, 0, request.Count)
	for range request.Count {
		random, err := common.GenerateRandomCharsKey(32)
		if err != nil {
			common.ApiErrorI18n(c, i18n.MsgDatabaseError)
			return
		}
		item := code
		item.Code = random
		codes = append(codes, item)
	}
	if err := model.DB.Transaction(func(tx *gorm.DB) error { return tx.Create(&codes).Error }); err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	recordManageAudit(c, "registration_code.create", map[string]any{"count": len(codes), "max_uses": code.MaxUses})
	common.ApiSuccess(c, codes)
}

func DeleteRegistrationCode(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	if err := model.DeleteRegistrationCode(id); err != nil {
		if errors.Is(err, model.ErrRegistrationTicketInvalid) {
			common.ApiErrorI18n(c, "registration.used_code_delete")
			return
		}
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	recordManageAudit(c, "registration_code.delete", map[string]any{"id": id})
	common.ApiSuccess(c, nil)
}
