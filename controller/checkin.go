package controller

import (
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

// GetCheckinStatus 获取用户签到状态和历史记录
func GetCheckinStatus(c *gin.Context) {
	setting := operation_setting.GetCheckinSetting()
	if !setting.Enabled {
		writeCheckinError(c, model.ErrCheckinDisabled)
		return
	}
	userId := c.GetInt("id")
	currentQuota, err := model.GetUserQuota(userId, true)
	if err != nil {
		writeCheckinError(c, model.ErrCheckinUnavailable)
		return
	}
	location, err := time.LoadLocation(setting.Timezone)
	if err != nil {
		writeCheckinError(c, model.ErrCheckinUnavailable)
		return
	}
	// 获取月份参数，默认为签到配置时区下的当前月份
	month := c.DefaultQuery("month", time.Now().In(location).Format("2006-01"))
	if parsed, parseErr := time.Parse("2006-01", month); parseErr != nil || parsed.Format("2006-01") != month {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": i18n.T(c, i18n.MsgInvalidParams)})
		return
	}

	stats, err := model.GetUserCheckinStats(userId, month)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"enabled":           setting.Enabled,
			"min_quota":         setting.MinQuota,
			"max_quota":         setting.MaxQuota,
			"quota_threshold":   setting.QuotaThreshold,
			"timezone":          setting.Timezone,
			"current_quota":     currentQuota,
			"can_checkin":       currentQuota < setting.QuotaThreshold && stats["checked_in_today"] != true,
			"ineligible_reason": checkinIneligibleReason(currentQuota, setting.QuotaThreshold, stats["checked_in_today"] == true),
			"stats":             stats,
		},
	})
}

// DoCheckin 执行用户签到
func DoCheckin(c *gin.Context) {
	setting := operation_setting.GetCheckinSetting()
	if !setting.Enabled {
		writeCheckinError(c, model.ErrCheckinDisabled)
		return
	}

	userId := c.GetInt("id")

	checkin, err := model.UserCheckin(userId)
	if err != nil {
		writeCheckinError(c, err)
		return
	}
	model.RecordLog(userId, model.LogTypeSystem, fmt.Sprintf("用户签到，获得额度 %s", logger.LogQuota(checkin.QuotaAwarded)))
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "签到成功",
		"data": gin.H{
			"quota_awarded": checkin.QuotaAwarded,
			"checkin_date":  checkin.CheckinDate},
	})
}

// GetCheckinLeaderboard 获取签到排行榜及用户今日战报
func GetCheckinLeaderboard(c *gin.Context) {
	setting := operation_setting.GetCheckinSetting()
	if !setting.Enabled {
		writeCheckinError(c, model.ErrCheckinDisabled)
		return
	}
	userId := c.GetInt("id")
	data, err := model.GetCheckinLeaderboard(userId)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    data,
	})
}

func checkinIneligibleReason(quota, threshold int, checkedToday bool) string {
	if checkedToday {
		return "CHECKIN_ALREADY_DONE"
	}
	if quota >= threshold {
		return "CHECKIN_QUOTA_NOT_BELOW_THRESHOLD"
	}
	return ""
}

func writeCheckinError(c *gin.Context, err error) {
	code, messageKey := "CHECKIN_TEMPORARILY_UNAVAILABLE", i18n.MsgCheckinUnavailable
	switch {
	case errors.Is(err, model.ErrCheckinDisabled):
		code, messageKey = "CHECKIN_DISABLED", i18n.MsgCheckinDisabled
	case errors.Is(err, model.ErrCheckinAlreadyDone):
		code, messageKey = "CHECKIN_ALREADY_DONE", i18n.MsgCheckinAlreadyToday
	case errors.Is(err, model.ErrCheckinQuotaIneligible):
		code, messageKey = "CHECKIN_QUOTA_NOT_BELOW_THRESHOLD", i18n.MsgCheckinQuotaThreshold
	}
	c.JSON(http.StatusOK, gin.H{"success": false, "code": code, "message": i18n.T(c, messageKey)})
}

// GetKuroFeedQuota returns the live wallet balance, including pending deductions.
func GetKuroFeedQuota(c *gin.Context) {
	if !operation_setting.GetCheckinSetting().Enabled {
		writeCheckinError(c, model.ErrCheckinDisabled)
		return
	}
	quota, err := model.GetUserQuota(c.GetInt("id"), false)
	if err != nil {
		writeCheckinError(c, model.ErrCheckinUnavailable)
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": gin.H{"quota": quota}})
}

// FeedKuro forfeits the authenticated user's confirmed balance without rewards.
func FeedKuro(c *gin.Context) {
	if !operation_setting.GetCheckinSetting().Enabled {
		writeCheckinError(c, model.ErrCheckinDisabled)
		return
	}
	var req struct {
		Quota int `json:"quota"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.Quota <= 0 || req.Quota > common.MaxWalletQuota {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": i18n.T(c, i18n.MsgInvalidParams)})
		return
	}
	userID := c.GetInt("id")
	ok, err := model.ForfeitUserQuota(userID, req.Quota)
	if err != nil {
		writeCheckinError(c, model.ErrCheckinUnavailable)
		return
	}
	if !ok {
		c.JSON(http.StatusConflict, gin.H{"success": false, "code": "QUOTA_CHANGED"})
		return
	}
	model.RecordLog(userID, model.LogTypeSystem, fmt.Sprintf("用户投喂小黑，主动放弃剩余额度 %s，无奖励", logger.LogQuota(req.Quota)))
	c.JSON(http.StatusOK, gin.H{"success": true})
}
