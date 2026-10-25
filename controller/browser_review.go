package controller

import (
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func GetBrowserReview(c *gin.Context) {
	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 || page > 1000000 {
		common.ApiErrorMsg(c, "invalid page")
		return
	}
	size, err := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	if err != nil || size < 1 || size > 100 {
		common.ApiErrorMsg(c, "invalid page_size")
		return
	}
	now := time.Now()
	ref := c.Query("browser_ref")
	userId := 0
	if raw := c.Query("user_id"); raw != "" {
		userId, err = strconv.Atoi(raw)
		if err != nil || userId <= 0 {
			common.ApiErrorMsg(c, "invalid user_id")
			return
		}
	}
	if ref != "" && (len(ref) != 64 || !model.ValidTokenFingerprint(ref)) {
		common.ApiErrorMsg(c, "invalid browser_ref")
		return
	}
	if ref != "" || userId > 0 {
		query := model.BrowserReviewQuery(model.DB, c.GetInt("role"), now)
		if ref != "" {
			query = query.Where("browser_review_events.browser_ref = ?", ref)
		}
		if userId > 0 {
			query = query.Where("browser_review_events.user_id = ?", userId)
		}
		var total int64
		if err := query.Count(&total).Error; err != nil {
			common.ApiError(c, err)
			return
		}
		events := make([]model.BrowserReviewEvent, 0)
		if err := query.Select("browser_review_events.*").Order("browser_review_events.created_at DESC").Order("browser_review_events.id DESC").Offset((page - 1) * size).Limit(size).Find(&events).Error; err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, gin.H{"items": events, "total": total})
		return
	}
	direction := c.DefaultQuery("direction", "browser")
	if direction != "browser" && direction != "user" {
		common.ApiErrorMsg(c, "invalid direction")
		return
	}
	rows, total, err := model.FindBrowserReviewGroups(c.GetInt("role"), direction == "user", (page-1)*size, size, now)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": rows, "total": total, "collection_enabled": service.BrowserReviewEnabled(), "retention_days": 30})
}
