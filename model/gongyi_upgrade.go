package model

import (
	"errors"
	"fmt"
	"strconv"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const gongyiUpgradeMarker = "upgrade.gongyi_v1"

type legacyCheckinLog struct {
	Id          int
	UserId      int
	RewardQuota int
	CheckinDate string
	CreatedAt   time.Time
}

func (legacyCheckinLog) TableName() string { return "checkin_logs" }

// MigrateGongyiUpgradeData only adds or backfills data. Legacy options and
// checkin_logs remain untouched so an operator can inspect or roll back them.
func MigrateGongyiUpgradeData() error {
	return DB.Transaction(func(tx *gorm.DB) error {
		mappings := map[string][]string{
			"checkin.enabled":         {"checkin_setting.enabled"},
			"checkin.reward_quota":    {"checkin_setting.min_quota", "checkin_setting.max_quota"},
			"checkin.quota_threshold": {"checkin_setting.quota_threshold"},
		}
		for oldKey, newKeys := range mappings {
			var old Option
			if err := tx.Where(&Option{Key: oldKey}).First(&old).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					continue
				}
				return err
			}
			for _, newKey := range newKeys {
				var count int64
				if err := tx.Model(&Option{}).Where(&Option{Key: newKey}).Count(&count).Error; err != nil {
					return err
				}
				if count == 0 {
					if err := tx.Create(&Option{Key: newKey, Value: old.Value}).Error; err != nil {
						return err
					}
				}
			}
		}

		if tx.Migrator().HasTable(&legacyCheckinLog{}) {
			var duplicates []struct {
				UserId      int
				CheckinDate string
				Count       int64
			}
			if err := tx.Model(&legacyCheckinLog{}).Select("user_id, checkin_date, COUNT(*) AS count").Group("user_id, checkin_date").Having("COUNT(*) > 1").Scan(&duplicates).Error; err != nil {
				return err
			}
			if len(duplicates) > 0 {
				return fmt.Errorf("legacy check-in history has duplicate user/date rows (first conflict: user %d date %s)", duplicates[0].UserId, duplicates[0].CheckinDate)
			}
			var legacy []legacyCheckinLog
			if err := tx.Order("id").Find(&legacy).Error; err != nil {
				return err
			}
			for _, item := range legacy {
				createdAt := item.CreatedAt.Unix()
				candidate := Checkin{UserId: item.UserId, CheckinDate: item.CheckinDate, QuotaAwarded: item.RewardQuota, CreatedAt: createdAt}
				result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&candidate)
				if result.Error != nil {
					return result.Error
				}
				var existing Checkin
				if err := tx.Where("user_id = ? AND checkin_date = ?", item.UserId, item.CheckinDate).First(&existing).Error; err != nil {
					return err
				}
				if existing.QuotaAwarded != item.RewardQuota {
					return fmt.Errorf("check-in history conflict for user %d date %s", item.UserId, item.CheckinDate)
				}
			}
		}

		marker := Option{Key: gongyiUpgradeMarker, Value: strconv.FormatInt(time.Now().Unix(), 10)}
		return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&marker).Error
	})
}
