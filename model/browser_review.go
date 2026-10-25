package model

import (
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

const BrowserReviewRetention = 30 * 24 * time.Hour

// BrowserReviewEvent contains evidence of successful browser operations only.
// BrowserRef is a one-way reference, never the signed cookie or a credential.
type BrowserReviewEvent struct {
	Id         int    `json:"id"`
	BrowserRef string `json:"browser_ref" gorm:"type:varchar(64);index:idx_browser_review_ref_time,priority:1"`
	ActorRole  int    `json:"-"`
	UserId     int    `json:"user_id" gorm:"index:idx_browser_review_user_time,priority:1"`
	CreatedAt  int64  `json:"created_at" gorm:"index:idx_browser_review_ref_time,priority:2;index:idx_browser_review_user_time,priority:2;index"`
	Action     string `json:"action" gorm:"type:varchar(24)"`
	TokenId    int    `json:"token_id"`
	Returned   bool   `json:"returned"`
	Ip         string `json:"ip" gorm:"type:varchar(64)"`
	UserAgent  string `json:"user_agent" gorm:"type:varchar(512)"`
}

type BrowserReviewGroup struct {
	BrowserRef          string `json:"browser_ref"`
	UserId              int    `json:"user_id"`
	RelatedCount        int64  `json:"related_count"`
	CookieIssuanceCount int64  `json:"cookie_issuance_count"`
	EventCount          int64  `json:"event_count"`
	FirstSeen           int64  `json:"first_seen"`
	LastSeen            int64  `json:"last_seen"`
}

// BrowserReviewQuery consistently applies retention and the viewer's role to
// both summaries and evidence. It never reads the independently configured log DB.
func BrowserReviewQuery(db *gorm.DB, viewerRole int, now time.Time) *gorm.DB {
	query := db.Model(&BrowserReviewEvent{}).Joins("JOIN users ON users.id = browser_review_events.user_id").
		Where("browser_review_events.created_at >= ? AND users.deleted_at IS NULL", now.Add(-BrowserReviewRetention).Unix())
	if viewerRole < common.RoleRootUser {
		query = query.Where("users.role < ? AND browser_review_events.actor_role IN ?", common.RoleRootUser, []int{common.RoleCommonUser, common.RoleAdminUser})
	}
	return query
}

func FindBrowserReviewGroups(viewerRole int, byUser bool, offset, limit int, now time.Time) ([]BrowserReviewGroup, int64, error) {
	// A newly issued cookie is only evidence after the browser has returned it.
	// This prevents cookie-blocking clients from appearing as constant new devices.
	confirmed := BrowserReviewQuery(DB, viewerRole, now).Select("browser_review_events.browser_ref").Where("browser_review_events.returned = ?", true)
	query := BrowserReviewQuery(DB, viewerRole, now)
	group := "browser_review_events.browser_ref"
	if byUser {
		group = "browser_review_events.user_id"
		// Issuance churn is kept separate from confirmed browser associations:
		// clearing, blocking, expiry and multiple devices can all cause new cookies.
		query = query.Select(`browser_review_events.user_id,
   COUNT(DISTINCT CASE WHEN browser_review_events.browser_ref IN (?) THEN browser_review_events.browser_ref END) AS related_count,
   SUM(CASE WHEN browser_review_events.returned = ? THEN 0 ELSE 1 END) AS cookie_issuance_count,
   COUNT(*) AS event_count, MIN(browser_review_events.created_at) AS first_seen, MAX(browser_review_events.created_at) AS last_seen`, confirmed, true).
			Group(group).Having(`COUNT(DISTINCT CASE WHEN browser_review_events.browser_ref IN (?) THEN browser_review_events.browser_ref END) >= ?
    OR SUM(CASE WHEN browser_review_events.returned = ? THEN 0 ELSE 1 END) >= ?`, confirmed, 2, true, 3)
	} else {
		query = query.Where("browser_review_events.browser_ref IN (?)", confirmed).
			Select(`browser_review_events.browser_ref, COUNT(DISTINCT browser_review_events.user_id) AS related_count,
    COUNT(*) AS event_count, MIN(browser_review_events.created_at) AS first_seen, MAX(browser_review_events.created_at) AS last_seen`).
			Group(group).Having("COUNT(DISTINCT browser_review_events.user_id) >= ?", 2)
	}

	var total int64
	if err := DB.Table("(?) AS review_groups", query).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	rows := make([]BrowserReviewGroup, 0)
	err := query.Order("related_count DESC").Order("last_seen DESC").Order(group).Offset(offset).Limit(limit).Scan(&rows).Error
	return rows, total, err
}

func DeleteExpiredBrowserReviewEvents(now time.Time) error {
	return DB.Where("created_at < ?", now.Add(-BrowserReviewRetention).Unix()).Delete(&BrowserReviewEvent{}).Error
}
