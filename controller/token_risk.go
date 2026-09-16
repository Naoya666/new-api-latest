package controller

import (
	"net"
	"net/http"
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

	cycle := strings.TrimSpace(c.Query("cycle"))
	if cycle == "" {
		_, cycle, err = operation_setting.TokenExpirationBoundary(time.Now())
		if err != nil {
			common.ApiError(c, err)
			return
		}
	}
	cycleStart, cycleEnd, err := operation_setting.TokenExpirationCycle(cycle)
	if err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}

	rows, err := model.FindSuspiciousTokenCreationUsers(
		cycleStart.Unix(), cycleEnd.Unix(), strings.TrimSpace(c.Query("username")), ipFilter, severity,
	)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for rowIndex := range rows {
		for ipIndex := range rows[rowIndex].RelatedIPs {
			rows[rowIndex].RelatedIPs[ipIndex].MaskedIP = maskTokenCreationIP(rows[rowIndex].RelatedIPs[ipIndex].IP)
			if c.Query("include_ip") != "true" {
				rows[rowIndex].RelatedIPs[ipIndex].IP = ""
			}
		}
	}
	total := len(rows)
	start := min((page-1)*pageSize, total)
	end := min(start+pageSize, total)
	settings := operation_setting.GetTokenSetting()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"items": rows[start:end], "total": total, "page": page, "page_size": pageSize,
			"cycle": cycle, "cycle_start": cycleStart.Unix(), "cycle_end": cycleEnd.Unix(),
			"collection_enabled":          settings.CreationIPRecordEnabled,
			"periodic_expiration_enabled": settings.PeriodicExpirationEnabled,
		},
	})
}
