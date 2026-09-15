package oauth

import (
	"context"
	"encoding/base64"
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

func TestDiscordExchangeTokenUsesBasicClientAuthentication(t *testing.T) {
	settings := system_setting.GetDiscordSettings()
	previousSettings := *settings
	previousAddress := system_setting.ServerAddress
	previousURL, previousClient := discordAPIBaseURL, discordHTTPClient
	*settings = system_setting.DiscordSettings{ClientId: "client-id", ClientSecret: "client-secret"}
	system_setting.ServerAddress = "https://example.com/"
	discordAPIBaseURL = "https://discord.test"
	discordHTTPClient = &http.Client{Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
		auth := request.Header.Get("Authorization")
		expected := "Basic " + base64.StdEncoding.EncodeToString([]byte("client-id:client-secret"))
		assert.Equal(t, expected, auth)
		body, err := io.ReadAll(request.Body)
		require.NoError(t, err)
		assert.Equal(t, "code=auth-code&grant_type=authorization_code&redirect_uri=https%3A%2F%2Fexample.com%2Foauth%2Fdiscord", string(body))
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"access_token":"access-token","token_type":"Bearer"}`)), Header: make(http.Header)}, nil
	})}
	t.Cleanup(func() {
		*settings = previousSettings
		system_setting.ServerAddress = previousAddress
		discordAPIBaseURL, discordHTTPClient = previousURL, previousClient
	})

	token, err := (&DiscordProvider{}).ExchangeToken(context.Background(), "auth-code", nil)
	require.NoError(t, err)
	assert.Equal(t, "access-token", token.AccessToken)
}
