package controller

import (
	"io"
	"net/http"
	"net/netip"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"golang.org/x/sync/singleflight"
)

type riskIPInfo struct {
	IP         string `json:"ip"`
	Success    bool   `json:"success"`
	Country    string `json:"country"`
	Region     string `json:"region"`
	City       string `json:"city"`
	Connection struct {
		ASN int    `json:"asn"`
		Org string `json:"org"`
		ISP string `json:"isp"`
	} `json:"connection"`
}

type riskIPCacheEntry struct {
	Info    riskIPInfo
	Expires time.Time
}

var riskIPCache = struct {
	sync.Mutex
	Entries map[string]riskIPCacheEntry
}{Entries: make(map[string]riskIPCacheEntry)}
var riskIPLookups singleflight.Group
var riskIPHTTPClient = &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

// GetRiskIPInfo is an explicit administrator lookup, never a relay-path call.
// Only literal public IPs are sent to the fixed HTTPS provider. No API token,
// account identifier, or request content is sent to the provider.
func GetRiskIPInfo(c *gin.Context) {
	ip, err := netip.ParseAddr(c.Query("ip"))
	if err != nil || ip.Zone() != "" || !ip.IsGlobalUnicast() || ip.IsPrivate() {
		common.ApiErrorMsg(c, "A public IP address is required")
		return
	}
	address := ip.Unmap().String()
	riskIPCache.Lock()
	cached, exists := riskIPCache.Entries[address]
	riskIPCache.Unlock()
	if exists && time.Now().Before(cached.Expires) {
		c.JSON(http.StatusOK, gin.H{"success": true, "data": cached.Info})
		return
	}
	result, err, _ := riskIPLookups.Do(address, func() (any, error) {
		req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, "https://ipwho.is/"+address+"?fields=ip,success,country,region,city,connection", nil)
		if err != nil {
			return nil, err
		}
		response, err := riskIPHTTPClient.Do(req)
		if err != nil {
			return nil, err
		}
		defer response.Body.Close()
		var info riskIPInfo
		if response.StatusCode != http.StatusOK {
			return nil, io.ErrUnexpectedEOF
		}
		if err := common.DecodeJson(io.LimitReader(response.Body, 64<<10), &info); err != nil {
			return nil, err
		}
		reportedIP, parseErr := netip.ParseAddr(info.IP)
		if !info.Success || parseErr != nil || reportedIP.Unmap() != ip.Unmap() {
			return nil, io.ErrUnexpectedEOF
		}
		riskIPCache.Lock()
		if len(riskIPCache.Entries) >= 1024 {
			clear(riskIPCache.Entries)
		}
		riskIPCache.Entries[address] = riskIPCacheEntry{Info: info, Expires: time.Now().Add(24 * time.Hour)}
		riskIPCache.Unlock()
		return info, nil
	})
	if err != nil {
		common.ApiErrorMsg(c, "IP lookup unavailable; retry later")
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": result})
}
