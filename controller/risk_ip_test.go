package controller

import (
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type riskIPTestTransport func(*http.Request) (*http.Response, error)

func (f riskIPTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestRiskIPLookupValidationCacheAndProviderFailure(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previousClient := riskIPHTTPClient
	riskIPCache.Lock()
	previousCache := riskIPCache.Entries
	riskIPCache.Entries = make(map[string]riskIPCacheEntry)
	riskIPCache.Unlock()
	t.Cleanup(func() {
		riskIPHTTPClient = previousClient
		riskIPCache.Lock()
		riskIPCache.Entries = previousCache
		riskIPCache.Unlock()
	})
	requests := 0
	riskIPHTTPClient = &http.Client{Transport: riskIPTestTransport(func(r *http.Request) (*http.Response, error) {
		requests++
		assert.Equal(t, "https", r.URL.Scheme)
		assert.Equal(t, "ipwho.is", r.URL.Host)
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"success":true,"ip":"8.8.8.8","country":"United States","connection":{"asn":15169,"org":"Google LLC"}}`)), Header: make(http.Header)}, nil
	})}
	router := gin.New()
	router.GET("/ip", GetRiskIPInfo)
	for _, address := range []string{"127.0.0.1", "10.0.0.1", "::1", "fe80::1", "https://example.com", "invalid"} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/ip?ip="+address, nil))
		assert.Contains(t, response.Body.String(), `"success":false`)
	}
	assert.Zero(t, requests)
	for range 2 {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/ip?ip=8.8.8.8", nil))
		assert.Contains(t, response.Body.String(), `"asn":15169`)
		assert.Contains(t, response.Body.String(), `"success":true`)
	}
	assert.Equal(t, 1, requests, "repeat lookup should use the server cache")
	for _, tc := range []struct {
		status int
		body   string
	}{{429, `{}`}, {200, `{"success":false}`}, {200, `invalid`}} {
		riskIPHTTPClient = &http.Client{Transport: riskIPTestTransport(func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: tc.status, Body: io.NopCloser(strings.NewReader(tc.body)), Header: make(http.Header)}, nil
		})}
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/ip?ip=1.1.1.1", nil))
		require.Contains(t, response.Body.String(), `"success":false`)
		assert.Contains(t, response.Body.String(), "IP lookup unavailable")
	}
}

func TestSuspiciousUserTimeRange(t *testing.T) {
	now := time.Date(2026, 11, 5, 6, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name, query string
		start, end  int64
		invalid     bool
	}{
		{name: "cross-day custom range", query: "start_timestamp=1793462400&end_timestamp=1793807999", start: 1793462400, end: 1793808000},
		{name: "one second", query: "start_timestamp=100&end_timestamp=100", start: 100, end: 101},
		{name: "missing end", query: "start_timestamp=100", invalid: true},
		{name: "missing start", query: "end_timestamp=100", invalid: true},
		{name: "empty pair", query: "start_timestamp=&end_timestamp=", invalid: true},
		{name: "reversed", query: "start_timestamp=101&end_timestamp=100", invalid: true},
		{name: "negative", query: "start_timestamp=-1&end_timestamp=100", invalid: true},
		{name: "malformed", query: "start_timestamp=hello&end_timestamp=100", invalid: true},
		{name: "overflow", query: "start_timestamp=100&end_timestamp=9223372036854775807", invalid: true},
		{name: "ambiguous cycle", query: "cycle=2026-11-05&start_timestamp=100&end_timestamp=200", invalid: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			values, err := url.ParseQuery(tc.query)
			require.NoError(t, err)
			window, err := parseSuspiciousUserTimeRange(values, now)
			if tc.invalid {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tc.start, window.Start)
			assert.Equal(t, tc.end, window.End)
			assert.Empty(t, window.Cycle)
		})
	}
	for _, query := range []string{"", "cycle=2026-11-02"} {
		values, err := url.ParseQuery(query)
		require.NoError(t, err)
		window, err := parseSuspiciousUserTimeRange(values, now)
		require.NoError(t, err)
		start, end, err := operation_setting.TokenExpirationCycle(window.Cycle)
		require.NoError(t, err)
		assert.Equal(t, start.Unix(), window.Start)
		assert.Equal(t, end.Unix(), window.End)
		if query != "" {
			assert.Equal(t, "2026-11-02", window.Cycle)
		}
	}
}
