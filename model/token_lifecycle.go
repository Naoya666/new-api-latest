package model

import (
	"context"
	"sort"
)

const tokenExpirationBatchSize = 100

type TokenExpirationStats struct {
	Scanned           int64 `json:"scanned"`
	Deleted           int64 `json:"deleted"`
	Batches           int   `json:"batches"`
	CacheFailureCount int64 `json:"cache_failure_count"`
	DatabaseFailures  int64 `json:"database_failure_count"`
}

func ExpireTokensCreatedBefore(ctx context.Context, boundary int64) (TokenExpirationStats, error) {
	stats := TokenExpirationStats{}
	for {
		if err := ctx.Err(); err != nil {
			return stats, err
		}

		var tokens []Token
		err := DB.WithContext(ctx).
			Select("id", commonKeyCol).
			Where("created_time < ?", boundary).
			Order("id").
			Limit(tokenExpirationBatchSize).
			Find(&tokens).Error
		if err != nil {
			stats.DatabaseFailures++
			return stats, err
		}
		if len(tokens) == 0 {
			return stats, nil
		}

		stats.Batches++
		stats.Scanned += int64(len(tokens))
		ids := make([]int, 0, len(tokens))
		for i := range tokens {
			ids = append(ids, tokens[i].Id)
			if err := invalidateTokenCacheForMutation(tokens[i].Key); err != nil {
				stats.CacheFailureCount++
			}
		}

		result := DB.WithContext(ctx).Where("id IN ?", ids).Delete(&Token{})
		if result.Error != nil {
			stats.DatabaseFailures++
			return stats, result.Error
		}
		stats.Deleted += result.RowsAffected
	}
}

type SuspiciousTokenCreationIP struct {
	IP                string `json:"-" gorm:"column:created_ip"`
	DistinctUserCount int64  `json:"distinct_user_count"`
	TotalTokenCount   int64  `json:"total_token_count"`
}

type SuspiciousTokenCreationEvidence struct {
	IP                string `json:"ip"`
	MaskedIP          string `json:"masked_ip"`
	DistinctUserCount int64  `json:"distinct_user_count"`
	UserTokenCount    int64  `json:"user_token_count"`
	TotalTokenCount   int64  `json:"total_token_count"`
	FirstCreatedAt    int64  `json:"first_created_at"`
	LastCreatedAt     int64  `json:"last_created_at"`
}

type SuspiciousTokenCreationUser struct {
	UserID       int                               `json:"user_id"`
	Username     string                            `json:"username"`
	UserStatus   int                               `json:"user_status"`
	UserGroup    string                            `json:"user_group"`
	Severity     string                            `json:"severity"`
	RelatedIPs   []SuspiciousTokenCreationEvidence `json:"related_ips"`
	TokenCount   int64                             `json:"token_count"`
	FirstCreated int64                             `json:"first_created_at"`
	LastCreated  int64                             `json:"last_created_at"`
}

type suspiciousTokenUserAggregate struct {
	CreatedIP      string `gorm:"column:created_ip"`
	UserID         int    `gorm:"column:user_id"`
	UserTokenCount int64  `gorm:"column:user_token_count"`
	FirstCreatedAt int64  `gorm:"column:first_created_at"`
	LastCreatedAt  int64  `gorm:"column:last_created_at"`
}

func tokenCreationSeverity(distinctUsers int64) string {
	if distinctUsers >= 5 {
		return "high"
	}
	if distinctUsers >= 3 {
		return "medium"
	}
	return "low"
}

func severityRank(severity string) int {
	switch severity {
	case "high":
		return 3
	case "medium":
		return 2
	case "low":
		return 1
	default:
		return 0
	}
}

func FindSuspiciousTokenCreationUsers(start, end int64, username, ip, severity string) ([]SuspiciousTokenCreationUser, error) {
	return findSuspiciousTokenCreationUsers(context.Background(), start, end, username, ip, severity)
}

func findSuspiciousTokenCreationUsers(ctx context.Context, start, end int64, username, ip, severity string) ([]SuspiciousTokenCreationUser, error) {
	groupQuery := DB.WithContext(ctx).Unscoped().Model(&Token{}).
		Select("created_ip, COUNT(DISTINCT user_id) AS distinct_user_count, COUNT(*) AS total_token_count").
		Where("created_time >= ? AND created_time < ? AND created_ip <> ''", start, end).
		Group("created_ip").
		Having("COUNT(DISTINCT user_id) >= ?", 2)
	if ip != "" {
		groupQuery = groupQuery.Where("created_ip = ?", ip)
	}
	var suspiciousIPs []SuspiciousTokenCreationIP
	if err := groupQuery.Scan(&suspiciousIPs).Error; err != nil {
		return nil, err
	}

	ipStats := make(map[string]SuspiciousTokenCreationIP, len(suspiciousIPs))
	ips := make([]string, 0, len(suspiciousIPs))
	for i := range suspiciousIPs {
		item := suspiciousIPs[i]
		if severity != "" && tokenCreationSeverity(item.DistinctUserCount) != severity {
			continue
		}
		ipStats[item.IP] = item
		ips = append(ips, item.IP)
	}
	if len(ips) == 0 {
		return []SuspiciousTokenCreationUser{}, nil
	}

	aggregates := make([]suspiciousTokenUserAggregate, 0)
	for batchStart := 0; batchStart < len(ips); batchStart += 100 {
		batchEnd := min(batchStart+100, len(ips))
		var batch []suspiciousTokenUserAggregate
		err := DB.WithContext(ctx).Unscoped().Model(&Token{}).
			Select("created_ip, user_id, COUNT(*) AS user_token_count, MIN(created_time) AS first_created_at, MAX(created_time) AS last_created_at").
			Where("created_time >= ? AND created_time < ? AND created_ip IN ?", start, end, ips[batchStart:batchEnd]).
			Group("created_ip, user_id").
			Scan(&batch).Error
		if err != nil {
			return nil, err
		}
		aggregates = append(aggregates, batch...)
	}

	userIDs := make([]int, 0)
	seenUserIDs := make(map[int]struct{})
	for i := range aggregates {
		if _, exists := seenUserIDs[aggregates[i].UserID]; exists {
			continue
		}
		seenUserIDs[aggregates[i].UserID] = struct{}{}
		userIDs = append(userIDs, aggregates[i].UserID)
	}
	var users []User
	query := DB.WithContext(ctx).Unscoped().Select("id", "username", "status", commonGroupCol).Where("id IN ?", userIDs)
	if username != "" {
		query = query.Where("username = ?", username)
	}
	if err := query.Find(&users).Error; err != nil {
		return nil, err
	}

	rowsByUser := make(map[int]*SuspiciousTokenCreationUser, len(users))
	for i := range users {
		user := users[i]
		rowsByUser[user.Id] = &SuspiciousTokenCreationUser{
			UserID: user.Id, Username: user.Username, UserStatus: user.Status,
			UserGroup: user.Group, RelatedIPs: make([]SuspiciousTokenCreationEvidence, 0),
		}
	}
	for i := range aggregates {
		aggregate := aggregates[i]
		row := rowsByUser[aggregate.UserID]
		if row == nil {
			continue
		}
		stats, exists := ipStats[aggregate.CreatedIP]
		if !exists {
			continue
		}
		evidence := SuspiciousTokenCreationEvidence{
			IP: aggregate.CreatedIP, DistinctUserCount: stats.DistinctUserCount,
			UserTokenCount: aggregate.UserTokenCount, TotalTokenCount: stats.TotalTokenCount,
			FirstCreatedAt: aggregate.FirstCreatedAt, LastCreatedAt: aggregate.LastCreatedAt,
		}
		row.RelatedIPs = append(row.RelatedIPs, evidence)
		row.TokenCount += aggregate.UserTokenCount
		if row.FirstCreated == 0 || aggregate.FirstCreatedAt < row.FirstCreated {
			row.FirstCreated = aggregate.FirstCreatedAt
		}
		if aggregate.LastCreatedAt > row.LastCreated {
			row.LastCreated = aggregate.LastCreatedAt
		}
		candidateSeverity := tokenCreationSeverity(stats.DistinctUserCount)
		if severityRank(candidateSeverity) > severityRank(row.Severity) {
			row.Severity = candidateSeverity
		}
	}

	rows := make([]SuspiciousTokenCreationUser, 0, len(rowsByUser))
	for _, row := range rowsByUser {
		if len(row.RelatedIPs) == 0 {
			continue
		}
		sort.Slice(row.RelatedIPs, func(i, j int) bool {
			return row.RelatedIPs[i].DistinctUserCount > row.RelatedIPs[j].DistinctUserCount
		})
		rows = append(rows, *row)
	}
	sort.Slice(rows, func(i, j int) bool {
		if severityRank(rows[i].Severity) != severityRank(rows[j].Severity) {
			return severityRank(rows[i].Severity) > severityRank(rows[j].Severity)
		}
		return rows[i].UserID < rows[j].UserID
	})
	return rows, nil
}
