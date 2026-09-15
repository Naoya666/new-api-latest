package oauth

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (function roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return function(request)
}

func TestDiscordAccessVerifierFailsClosedAndAcceptsAnyRequiredRole(t *testing.T) {
	settings := system_setting.GetDiscordSettings()
	previousSettings := *settings
	previousURL, previousClient := discordAPIBaseURL, discordHTTPClient
	*settings = system_setting.DiscordSettings{GuildVerifyEnabled: true, RequiredGuildId: "123456789012345678", RequiredRoleIds: "111111111111111111,222222222222222222"}
	t.Cleanup(func() {
		*settings = previousSettings
		discordAPIBaseURL, discordHTTPClient = previousURL, previousClient
	})

	tests := []struct {
		name       string
		status     int
		body       string
		wantDenied bool
		wantError  bool
	}{
		{name: "matching role", status: http.StatusOK, body: `{"roles":["222222222222222222"],"pending":false}`},
		{name: "missing role", status: http.StatusOK, body: `{"roles":["333333333333333333"],"pending":false}`, wantDenied: true, wantError: true},
		{name: "pending membership", status: http.StatusOK, body: `{"roles":["222222222222222222"],"pending":true}`, wantDenied: true, wantError: true},
		{name: "not a member", status: http.StatusNotFound, body: `{}`, wantDenied: true, wantError: true},
		{name: "rate limited", status: http.StatusTooManyRequests, body: `{}`, wantError: true},
		{name: "malformed response", status: http.StatusOK, body: `{`, wantError: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			discordAPIBaseURL = "https://discord.test"
			discordHTTPClient = &http.Client{Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
				assert.Equal(t, "Bearer secret-token", request.Header.Get("Authorization"))
				return &http.Response{StatusCode: test.status, Body: io.NopCloser(strings.NewReader(test.body)), Header: make(http.Header)}, nil
			})}
			err := (&DiscordProvider{}).VerifyAccess(context.Background(), &OAuthToken{AccessToken: "secret-token"}, &OAuthUser{}, "login")
			if test.wantError {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
			var denied *AccessDeniedError
			assert.Equal(t, test.wantDenied, errors.As(err, &denied))
		})
	}
}
