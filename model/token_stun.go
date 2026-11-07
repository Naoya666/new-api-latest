package model

import (
	"context"
	"net"
	"slices"
	"strings"
)

// NormalizeStunIPs bounds untrusted optional telemetry and discards malformed,
// local and duplicate addresses without making creation depend on the probe.
func NormalizeStunIPs(value any) string {
	values, ok := value.([]any)
	if !ok {
		return ""
	}
	ips := make([]string, 0, min(len(values), 8))
	for _, value := range values[:min(len(values), 32)] {
		text, ok := value.(string)
		if !ok || len(text) > 45 {
			continue
		}
		ip := net.ParseIP(strings.TrimSpace(text))
		if ip == nil || !ip.IsGlobalUnicast() || ip.IsPrivate() {
			continue
		}
		normalized := ip.String()
		if slices.Contains(ips, normalized) {
			continue
		}
		ips = append(ips, normalized)
		if len(ips) == 8 {
			break
		}
	}
	return strings.Join(ips, ",")
}

type StunIPEvidence struct {
	SuspiciousTokenCreationEvidence
	Family string `json:"family"`
}

// findTokenStunEvidence preserves each source separately from request IPs.
// A full address match is a review signal, not proof of a shared identity.
func findTokenStunEvidence(ctx context.Context, start, end int64) (map[int][]StunIPEvidence, error) {
	var tokens []Token
	if err := DB.WithContext(ctx).Unscoped().Select("user_id", "created_time", "stun_ips").
		Where("created_time >= ? AND created_time < ? AND stun_ips <> ''", start, end).Find(&tokens).Error; err != nil {
		return nil, err
	}
	byIP := make(map[string]map[int]*StunIPEvidence)
	for _, token := range tokens {
		seen := make(map[string]bool)
		for address := range strings.SplitSeq(token.StunIPs, ",") {
			ip := net.ParseIP(address)
			if ip == nil || !ip.IsGlobalUnicast() || ip.IsPrivate() {
				continue
			}
			address = ip.String()
			if seen[address] {
				continue
			}
			seen[address] = true
			if byIP[address] == nil {
				byIP[address] = make(map[int]*StunIPEvidence)
			}
			evidence := byIP[address][token.UserId]
			if evidence == nil {
				family := "ipv6"
				if ip.To4() != nil {
					family = "ipv4"
				}
				evidence = &StunIPEvidence{SuspiciousTokenCreationEvidence: SuspiciousTokenCreationEvidence{IP: address, FirstCreatedAt: token.CreatedTime}, Family: family}
				byIP[address][token.UserId] = evidence
			}
			evidence.UserTokenCount++
			evidence.FirstCreatedAt = min(evidence.FirstCreatedAt, token.CreatedTime)
			evidence.LastCreatedAt = max(evidence.LastCreatedAt, token.CreatedTime)
		}
	}
	result := make(map[int][]StunIPEvidence)
	for _, users := range byIP {
		var total int64
		for _, evidence := range users {
			total += evidence.UserTokenCount
		}
		for userID, evidence := range users {
			evidence.DistinctUserCount = int64(len(users))
			evidence.TotalTokenCount = total
			result[userID] = append(result[userID], *evidence)
		}
	}
	for userID := range result {
		slices.SortFunc(result[userID], func(a, b StunIPEvidence) int {
			if a.DistinctUserCount != b.DistinctUserCount {
				if a.DistinctUserCount > b.DistinctUserCount {
					return -1
				}
				return 1
			}
			if a.Family != b.Family {
				if a.Family == "ipv6" {
					return -1
				}
				return 1
			}
			return strings.Compare(a.IP, b.IP)
		})
	}
	return result, nil
}
