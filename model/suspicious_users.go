package model

import (
	"context"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const RiskEventRPM = "newapi_rpm_limit"

type RiskDimension struct {
	Key       string `json:"key"`
	Value     int    `json:"value"`
	Threshold int    `json:"threshold"`
	Points    int    `json:"points"`
}

type RequestIPEvidence struct {
	IP       string `json:"ip"`
	MaskedIP string `json:"masked_ip"`
	Requests int    `json:"requests"`
	Users    int    `json:"users"`
}

type RequestTokenEvidence struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Requests int    `json:"requests"`
}

type SuspiciousUserActivity struct {
	SuspiciousTokenCreationUser
	StunIPs            []StunIPEvidence       `json:"stun_ips"`
	Score              int                    `json:"score"`
	Dimensions         []RiskDimension        `json:"dimensions"`
	RequestCount       int                    `json:"request_count"`
	IPRequestCount     int                    `json:"ip_request_count"`
	IPCount            int                    `json:"ip_count"`
	SharedIPCount      int                    `json:"shared_ip_count"`
	PeakIPs            int                    `json:"peak_ips"`
	PeakRequests       int                    `json:"peak_requests"`
	RPMRejects         int                    `json:"rpm_rejects"`
	AverageSeconds     float64                `json:"average_seconds"`
	SuccessfulRequests int                    `json:"successful_requests"`
	FirstRequestAt     int64                  `json:"first_request_at"`
	LastRequestAt      int64                  `json:"last_request_at"`
	RequestIPs         []RequestIPEvidence    `json:"request_ips"`
	RequestTokens      []RequestTokenEvidence `json:"request_tokens"`
	SharedIPs          []RequestIPEvidence    `json:"shared_ips"`
	RequestTokenCount  int                    `json:"request_token_count"`
}

// AggregateSuspiciousActivity counts one client request across retry/error and
// consume records. Blank historical request IDs remain independent observations.
// Peaks use recorded completion timestamps, not inferred request arrival times.
func AggregateSuspiciousActivity(logs []Log) map[int]*SuspiciousUserActivity {
	type activityEvent struct {
		UserId    int
		CreatedAt int64
		Type      int
		Ip        string
		RequestId string
		TokenId   int
		TokenName string
		UseTime   int
		RPMReject bool
	}
	unique := make([]activityEvent, 0, len(logs))
	seen := make(map[struct {
		user    int
		request string
	}]int)
	for _, log := range logs {
		if log.UserId <= 0 {
			continue
		}
		event := activityEvent{UserId: log.UserId, CreatedAt: log.CreatedAt, Type: log.Type, Ip: log.Ip, RequestId: log.RequestId, TokenId: log.TokenId, TokenName: log.TokenName, UseTime: log.UseTime}
		if log.Type == LogTypeError && strings.Contains(log.Other, RiskEventRPM) {
			var other struct {
				AdminInfo struct {
					RiskEvent string `json:"risk_event"`
				} `json:"admin_info"`
			}
			event.RPMReject = common.UnmarshalJsonStr(log.Other, &other) == nil && other.AdminInfo.RiskEvent == RiskEventRPM
		}
		if log.RequestId != "" {
			key := struct {
				user    int
				request string
			}{log.UserId, log.RequestId}
			if index, exists := seen[key]; exists {
				previous := unique[index]
				// Preserve the latest success, or the earliest failed attempt
				// if there was no success, independently of database row order.
				if event.Type == LogTypeConsume && (previous.Type != LogTypeConsume || event.CreatedAt >= previous.CreatedAt) ||
					event.Type != LogTypeConsume && previous.Type != LogTypeConsume && event.CreatedAt < previous.CreatedAt {
					unique[index] = event
				}
				continue
			}
			seen[key] = len(unique)
		}
		unique = append(unique, event)
	}
	// A successful retry may have a later completion time than its first error.
	slices.SortFunc(unique, func(a, b activityEvent) int {
		if a.CreatedAt < b.CreatedAt {
			return -1
		}
		if a.CreatedAt > b.CreatedAt {
			return 1
		}
		return 0
	})
	byUser := make(map[int][]int)
	ipUsers := make(map[string]map[int]bool)
	for index, log := range unique {
		byUser[log.UserId] = append(byUser[log.UserId], index)
		if log.Ip != "" {
			if ipUsers[log.Ip] == nil {
				ipUsers[log.Ip] = make(map[int]bool)
			}
			ipUsers[log.Ip][log.UserId] = true
		}
	}
	result := make(map[int]*SuspiciousUserActivity, len(byUser))
	for userID, events := range byUser {
		row := &SuspiciousUserActivity{SuspiciousTokenCreationUser: SuspiciousTokenCreationUser{UserID: userID, RelatedIPs: []SuspiciousTokenCreationEvidence{}}, RequestCount: len(events), Dimensions: []RiskDimension{}, RequestIPs: []RequestIPEvidence{}, RequestTokens: []RequestTokenEvidence{}}
		row.FirstRequestAt = unique[events[0]].CreatedAt
		row.LastRequestAt = unique[events[len(events)-1]].CreatedAt
		ips := make(map[string]int)
		tokens := make(map[int]*RequestTokenEvidence)
		windowIPs := make(map[string]int)
		left := 0
		for right, eventIndex := range events {
			event := unique[eventIndex]
			if event.Ip != "" {
				ips[event.Ip]++
				row.IPRequestCount++
				windowIPs[event.Ip]++
			}
			for unique[events[left]].CreatedAt <= event.CreatedAt-60 {
				if ip := unique[events[left]].Ip; ip != "" {
					windowIPs[ip]--
					if windowIPs[ip] == 0 {
						delete(windowIPs, ip)
					}
				}
				left++
			}
			row.PeakIPs = max(row.PeakIPs, len(windowIPs))
			row.PeakRequests = max(row.PeakRequests, right-left+1)
			if event.Type == LogTypeConsume {
				row.AverageSeconds += float64(max(0, event.UseTime))
				row.SuccessfulRequests++
			}
			if event.RPMReject {
				row.RPMRejects++
			}
			if event.TokenId > 0 {
				if tokens[event.TokenId] == nil {
					tokens[event.TokenId] = &RequestTokenEvidence{ID: event.TokenId, Name: event.TokenName}
				}
				tokens[event.TokenId].Requests++
			}
		}
		if row.SuccessfulRequests > 0 {
			row.AverageSeconds /= float64(row.SuccessfulRequests)
		}
		row.IPCount = len(ips)
		for ip, count := range ips {
			users := len(ipUsers[ip])
			if users >= 3 {
				row.SharedIPCount++
			}
			row.RequestIPs = append(row.RequestIPs, RequestIPEvidence{IP: ip, Requests: count, Users: users})
		}
		slices.SortFunc(row.RequestIPs, func(a, b RequestIPEvidence) int {
			if a.Requests != b.Requests {
				return b.Requests - a.Requests
			}
			return strings.Compare(a.IP, b.IP)
		})
		for _, token := range tokens {
			row.RequestTokens = append(row.RequestTokens, *token)
		}
		slices.SortFunc(row.RequestTokens, func(a, b RequestTokenEvidence) int {
			if a.Requests != b.Requests {
				return b.Requests - a.Requests
			}
			return a.ID - b.ID
		})
		result[userID] = row
	}
	return result
}

// ScoreSuspiciousActivity exposes the exact thresholds and additive points so
// an administrator can audit the score. Network-provider labels do not score.
func ScoreSuspiciousActivity(row *SuspiciousUserActivity) {
	creationUsers, uncoveredCreationUsers := 0, 0
	stunV4Users, stunV6Users := 0, 0
	sharedStun := make(map[string]bool)
	for _, ip := range row.StunIPs {
		if ip.DistinctUserCount < 2 {
			continue
		}
		sharedStun[ip.IP] = true
		if ip.Family == "ipv6" {
			stunV6Users = max(stunV6Users, int(ip.DistinctUserCount))
		} else {
			stunV4Users = max(stunV4Users, int(ip.DistinctUserCount))
		}
	}
	for _, ip := range row.RelatedIPs {
		creationUsers = max(creationUsers, int(ip.DistinctUserCount))
		if !sharedStun[ip.IP] {
			uncoveredCreationUsers = max(uncoveredCreationUsers, int(ip.DistinctUserCount))
		}
	}
	dimensions := []RiskDimension{
		{Key: "creation_users", Value: creationUsers, Threshold: 2, Points: 10},
		{Key: "stun_ipv4_users", Value: stunV4Users, Threshold: 2, Points: 10},
		{Key: "stun_ipv6_users", Value: stunV6Users, Threshold: 2, Points: 20},
		{Key: "ip_count", Value: row.IPCount, Threshold: 10, Points: 20},
		{Key: "peak_ips", Value: row.PeakIPs, Threshold: 3, Points: 25},
		{Key: "shared_ips", Value: row.SharedIPCount, Threshold: 1, Points: 20},
		{Key: "peak_requests", Value: row.PeakRequests, Threshold: 60, Points: 10},
		{Key: "rpm_rejects", Value: row.RPMRejects, Threshold: 1, Points: 25},
	}
	// Keep the observed count accurate while preventing duplicate source points.
	if uncoveredCreationUsers < 2 {
		dimensions[0].Points = 0
	}
	row.Score = 0
	row.Dimensions = dimensions
	for i := range row.Dimensions {
		dimension := &row.Dimensions[i]
		if dimension.Value < dimension.Threshold {
			dimension.Points = 0
		}
		row.Score += dimension.Points
	}
	row.Score = min(100, row.Score)
	row.Severity = "low"
	if row.Score >= 60 {
		row.Severity = "high"
	} else if row.Score >= 30 {
		row.Severity = "medium"
	}
}

func buildSuspiciousUserAnalysis(ctx context.Context, start, end int64) (*suspiciousUserAnalysis, error) {
	creation, err := findSuspiciousTokenCreationUsers(ctx, start, end, "", "", "")
	if err != nil {
		return nil, err
	}
	var logs []Log
	err = LOG_DB.WithContext(ctx).Model(&Log{}).
		Select("user_id, created_at, type, ip, request_id, token_id, token_name, use_time, CASE WHEN type = ? THEN other ELSE '' END AS other", LogTypeError).
		Where("created_at >= ? AND created_at < ? AND type IN ?", start, end, []int{LogTypeConsume, LogTypeError}).
		Order("created_at DESC").Order("request_id DESC").Find(&logs).Error
	if err != nil {
		return nil, err
	}
	byUser := AggregateSuspiciousActivity(logs)
	for _, item := range creation {
		if byUser[item.UserID] == nil {
			byUser[item.UserID] = &SuspiciousUserActivity{RequestIPs: []RequestIPEvidence{}, RequestTokens: []RequestTokenEvidence{}}
		}
		byUser[item.UserID].SuspiciousTokenCreationUser = item
	}
	stun, err := findTokenStunEvidence(ctx, start, end)
	if err != nil {
		return nil, err
	}
	for userID, evidence := range stun {
		if byUser[userID] == nil {
			byUser[userID] = &SuspiciousUserActivity{SuspiciousTokenCreationUser: SuspiciousTokenCreationUser{UserID: userID, RelatedIPs: []SuspiciousTokenCreationEvidence{}}, RequestIPs: []RequestIPEvidence{}, RequestTokens: []RequestTokenEvidence{}}
		}
		byUser[userID].StunIPs = evidence
	}
	ids := make([]int, 0, len(byUser))
	for id, row := range byUser {
		ScoreSuspiciousActivity(row)
		if row.Score == 0 {
			continue
		}
		ids = append(ids, id)
	}
	rows := make([]SuspiciousUserActivity, 0, len(ids))
	// The primary database and the log database may use different dialects or hosts.
	for offset := 0; offset < len(ids); offset += 200 {
		var users []User
		query := DB.WithContext(ctx).Unscoped().Select("id", "username", "status", commonGroupCol).Where("id IN ?", ids[offset:min(offset+200, len(ids))])
		if err := query.Find(&users).Error; err != nil {
			return nil, err
		}
		for _, user := range users {
			row := byUser[user.Id]
			row.SharedIPs = make([]RequestIPEvidence, 0)
			for _, entry := range row.RequestIPs {
				if entry.Users >= 3 {
					row.SharedIPs = append(row.SharedIPs, entry)
				}
			}
			row.RequestTokenCount = len(row.RequestTokens)
			row.UserID = user.Id
			row.Username = user.Username
			row.UserStatus = user.Status
			row.UserGroup = user.Group
			rows = append(rows, *row)
		}
	}
	slices.SortFunc(rows, func(a, b SuspiciousUserActivity) int {
		if a.Score != b.Score {
			return b.Score - a.Score
		}
		return a.UserID - b.UserID
	})
	return &suspiciousUserAnalysis{Rows: rows}, nil
}
