package model

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
	"gorm.io/gorm"
)

const RiskAnalysisCacheTTL = time.Minute

// Snapshots retain aggregates, not request logs or their JSON payloads.
// Cache at most four windows and run only one calculation at a time.
type suspiciousUserAnalysis struct {
	Rows        []SuspiciousUserActivity
	Partial     bool
	GeneratedAt int64
}

type suspiciousUserAnalysisKey struct {
	Start, End    int64
	MainDB, LogDB *gorm.DB
}

type suspiciousUserAnalysisEntry struct {
	Analysis  *suspiciousUserAnalysis
	ExpiresAt time.Time
	LastUsed  time.Time
}

type suspiciousUserAnalysisCache struct {
	mu          sync.Mutex
	entries     map[suspiciousUserAnalysisKey]suspiciousUserAnalysisEntry
	loads       singleflight.Group
	calculation chan struct{}
	now         func() time.Time
}

func newSuspiciousUserAnalysisCache() *suspiciousUserAnalysisCache {
	return &suspiciousUserAnalysisCache{entries: make(map[suspiciousUserAnalysisKey]suspiciousUserAnalysisEntry), calculation: make(chan struct{}, 1), now: time.Now}
}

var riskAnalysisCache = newSuspiciousUserAnalysisCache()

func (cache *suspiciousUserAnalysisCache) cached(key suspiciousUserAnalysisKey) *suspiciousUserAnalysis {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	entry, ok := cache.entries[key]
	if !ok {
		return nil
	}
	now := cache.now()
	if !now.Before(entry.ExpiresAt) {
		delete(cache.entries, key)
		return nil
	}
	entry.LastUsed = now
	cache.entries[key] = entry
	return entry.Analysis
}

func (cache *suspiciousUserAnalysisCache) get(ctx context.Context, key suspiciousUserAnalysisKey, load func(context.Context) (*suspiciousUserAnalysis, error)) (*suspiciousUserAnalysis, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if cached := cache.cached(key); cached != nil {
		return cached, nil
	}
	result := cache.loads.DoChan(fmt.Sprintf("%p:%p:%d:%d", key.MainDB, key.LogDB, key.Start, key.End), func() (any, error) {
		if cached := cache.cached(key); cached != nil {
			return cached, nil
		}
		// One cancelled browser request must not cancel a calculation shared with
		// other administrators. The calculation still has a fixed time budget.
		loadCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancel()
		select {
		case cache.calculation <- struct{}{}:
			defer func() { <-cache.calculation }()
		case <-loadCtx.Done():
			return nil, loadCtx.Err()
		}
		analysis, err := load(loadCtx)
		if err != nil {
			return nil, err
		}
		if err := loadCtx.Err(); err != nil {
			return nil, err
		}
		now := cache.now()
		analysis.GeneratedAt = now.Unix()
		cache.mu.Lock()
		for entryKey, entry := range cache.entries {
			if !now.Before(entry.ExpiresAt) {
				delete(cache.entries, entryKey)
			}
		}
		if len(cache.entries) >= 4 {
			var oldestKey suspiciousUserAnalysisKey
			var oldest time.Time
			for entryKey, entry := range cache.entries {
				if oldest.IsZero() || entry.LastUsed.Before(oldest) {
					oldestKey = entryKey
					oldest = entry.LastUsed
				}
			}
			delete(cache.entries, oldestKey)
		}
		cache.entries[key] = suspiciousUserAnalysisEntry{Analysis: analysis, ExpiresAt: now.Add(RiskAnalysisCacheTTL), LastUsed: now}
		cache.mu.Unlock()
		return analysis, nil
	})
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case value := <-result:
		if value.Err != nil {
			return nil, value.Err
		}
		return value.Val.(*suspiciousUserAnalysis), nil
	}
}

type SuspiciousUsersQuery struct {
	Start, End             int64
	Username, IP, Severity string
	Page, PageSize         int
}

type SuspiciousUsersPage struct {
	Items       []SuspiciousUserActivity
	Total       int
	Partial     bool
	GeneratedAt int64
}

func FindSuspiciousUsersPage(ctx context.Context, query SuspiciousUsersQuery) (SuspiciousUsersPage, error) {
	key := suspiciousUserAnalysisKey{Start: query.Start, End: query.End, MainDB: DB, LogDB: LOG_DB}
	analysis, err := riskAnalysisCache.get(ctx, key, func(loadCtx context.Context) (*suspiciousUserAnalysis, error) {
		return buildSuspiciousUserAnalysis(loadCtx, query.Start, query.End)
	})
	if err != nil {
		return SuspiciousUsersPage{}, err
	}
	result := SuspiciousUsersPage{Items: []SuspiciousUserActivity{}, Partial: analysis.Partial, GeneratedAt: analysis.GeneratedAt}
	rows := analysis.Rows
	filtered := query.Username != "" || query.IP != "" || query.Severity != ""
	if !filtered {
		result.Total = len(rows)
		if query.PageSize > 0 {
			start := len(rows)
			if max(1, query.Page)-1 <= len(rows)/query.PageSize {
				start = (max(1, query.Page) - 1) * query.PageSize
			}
			rows = rows[start : start+min(query.PageSize, len(rows)-start)]
		}
	}
	for _, row := range rows {
		if filtered {
			if query.Username != "" && row.Username != query.Username || query.Severity != "" && row.Severity != query.Severity {
				continue
			}
			if query.IP != "" {
				matched := slices.ContainsFunc(row.StunIPs, func(entry StunIPEvidence) bool { return entry.IP == query.IP }) || slices.ContainsFunc(row.RequestIPs, func(entry RequestIPEvidence) bool { return entry.IP == query.IP }) ||
					slices.ContainsFunc(row.RelatedIPs, func(entry SuspiciousTokenCreationEvidence) bool { return entry.IP == query.IP })
				if !matched {
					continue
				}
			}
			index := result.Total
			result.Total++
			// Division avoids overflowing (page-1)*pageSize for hostile page values.
			if query.PageSize > 0 && index/query.PageSize != max(1, query.Page)-1 {
				continue
			}
		}
		// Returned evidence must never alias the cached snapshot: the controller
		// masks IPs in place, and concurrent requests may ask for unmasked evidence.
		row.Dimensions = slices.Clone(row.Dimensions)
		row.RelatedIPs = slices.Clone(row.RelatedIPs)
		row.StunIPs = append([]StunIPEvidence{}, row.StunIPs[:min(20, len(row.StunIPs))]...)
		row.RequestIPs = slices.Clone(row.RequestIPs[:min(20, len(row.RequestIPs))])
		row.SharedIPs = slices.Clone(row.SharedIPs[:min(20, len(row.SharedIPs))])
		row.RequestTokens = slices.Clone(row.RequestTokens[:min(20, len(row.RequestTokens))])
		result.Items = append(result.Items, row)
	}
	return result, nil
}

// FindSuspiciousUsers preserves the unpaginated model API for existing callers.
func FindSuspiciousUsers(ctx context.Context, start, end int64, username, ip, severity string) ([]SuspiciousUserActivity, bool, error) {
	page, err := FindSuspiciousUsersPage(ctx, SuspiciousUsersQuery{Start: start, End: end, Username: username, IP: ip, Severity: severity})
	return page.Items, page.Partial, err
}
