package controller

import (
	"errors"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

func maskTokenCreationIP(value string) string {
	ip := net.ParseIP(value)
	if ip == nil {
		return ""
	}
	if ipv4 := ip.To4(); ipv4 != nil {
		return strconv.Itoa(int(ipv4[0])) + "." + strconv.Itoa(int(ipv4[1])) + "." + strconv.Itoa(int(ipv4[2])) + ".*"
	}
	parts := strings.Split(ip.String(), ":")
	if len(parts) > 3 {
		return strings.Join(parts[:3], ":") + ":*"
	}
	return ip.String()
}

func GetSuspiciousTokenCreationUsers(c *gin.Context) {
	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 {
		common.ApiErrorMsg(c, "page must be a positive integer")
		return
	}
	pageSize, err := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	if err != nil || pageSize < 1 || pageSize > 100 {
		common.ApiErrorMsg(c, "page_size must be between 1 and 100")
		return
	}

	severity := strings.TrimSpace(c.Query("severity"))
	if severity != "" && severity != "low" && severity != "medium" && severity != "high" {
		common.ApiErrorMsg(c, "severity must be low, medium, or high")
		return
	}
	ipFilter := strings.TrimSpace(c.Query("ip"))
	if ipFilter != "" {
		parsed := net.ParseIP(ipFilter)
		if parsed == nil {
			common.ApiErrorMsg(c, "ip must be a valid IPv4 or IPv6 address")
			return
		}
		ipFilter = parsed.String()
	}

	window, err := parseSuspiciousUserTimeRange(c.Request.URL.Query(), time.Now())
	if err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}

	result, err := model.FindSuspiciousUsersPage(c.Request.Context(), model.SuspiciousUsersQuery{
		Start: window.Start, End: window.End, Username: strings.TrimSpace(c.Query("username")), IP: ipFilter, Severity: severity, Page: page, PageSize: pageSize,
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rows := result.Items
	for rowIndex := range rows {
		for _, entries := range [][]model.RequestIPEvidence{rows[rowIndex].RequestIPs, rows[rowIndex].SharedIPs} {
			for index := range entries {
				entries[index].MaskedIP = maskTokenCreationIP(entries[index].IP)
				if c.Query("include_ip") != "true" {
					entries[index].IP = ""
				}
			}
		}
		for index := range rows[rowIndex].StunIPs {
			entry := &rows[rowIndex].StunIPs[index]
			entry.MaskedIP = maskTokenCreationIP(entry.IP)
			if c.Query("include_ip") != "true" {
				entry.IP = ""
			}
		}
		for ipIndex := range rows[rowIndex].RelatedIPs {
			rows[rowIndex].RelatedIPs[ipIndex].MaskedIP = maskTokenCreationIP(rows[rowIndex].RelatedIPs[ipIndex].IP)
			if c.Query("include_ip") != "true" {
				rows[rowIndex].RelatedIPs[ipIndex].IP = ""
			}
		}
	}
	settings := operation_setting.GetTokenSetting()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			// Keep legacy response fields; zero means no log-count limit.
			"partial": result.Partial, "log_limit": 0, "items": rows, "total": result.Total, "page": page, "page_size": pageSize,
			"cycle": window.Cycle, "cycle_start": window.Start, "cycle_end": window.End,
			"start_timestamp": window.Start, "end_timestamp": window.End - 1,
			"generated_at": result.GeneratedAt, "cache_ttl_seconds": int64(model.RiskAnalysisCacheTTL / time.Second),
			"collection_enabled":          settings.CreationIPRecordEnabled,
			"periodic_expiration_enabled": settings.PeriodicExpirationEnabled,
		},
	})
}

// End is exclusive internally. The API accepts an inclusive end timestamp so
// whole-day presets include their final second without overlapping query windows.
type suspiciousUserTimeRange struct {
	Start int64
	End   int64
	Cycle string
}

func parseSuspiciousUserTimeRange(values url.Values, now time.Time) (suspiciousUserTimeRange, error) {
	cycle := strings.TrimSpace(values.Get("cycle"))
	_, hasStart := values["start_timestamp"]
	_, hasEnd := values["end_timestamp"]
	if hasStart || hasEnd {
		if !hasStart || !hasEnd {
			return suspiciousUserTimeRange{}, errors.New("start_timestamp and end_timestamp must be provided together")
		}
		if cycle != "" {
			return suspiciousUserTimeRange{}, errors.New("cycle cannot be combined with a custom time range")
		}
		start, startErr := strconv.ParseInt(values.Get("start_timestamp"), 10, 64)
		end, endErr := strconv.ParseInt(values.Get("end_timestamp"), 10, 64)
		// Bound dates to the representable calendar range before converting the
		// inclusive endpoint, preventing integer overflow and unusable UI dates.
		const maxTimestamp int64 = 253402300799 // 9999-12-31T23:59:59Z
		if startErr != nil || endErr != nil || start < 0 || end < start || end > maxTimestamp {
			return suspiciousUserTimeRange{}, errors.New("timestamps must be valid non-negative Unix seconds with start_timestamp <= end_timestamp")
		}
		return suspiciousUserTimeRange{Start: start, End: end + 1}, nil
	}
	var err error
	if cycle == "" {
		_, cycle, err = operation_setting.TokenExpirationBoundary(now)
		if err != nil {
			return suspiciousUserTimeRange{}, err
		}
	}
	start, end, err := operation_setting.TokenExpirationCycle(cycle)
	if err != nil {
		return suspiciousUserTimeRange{}, err
	}
	return suspiciousUserTimeRange{Start: start.Unix(), End: end.Unix(), Cycle: cycle}, nil
}
