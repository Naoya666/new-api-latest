package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRegistrationCodeTest(t *testing.T) *model.RegistrationCode {
	t.Helper()
	setupSecurityEnrollmentTest(t)
	oldRegister, oldGate, oldPassword, oldEmail, oldDefaultToken := common.RegisterEnabled, common.RegistrationCodeEnabled, common.PasswordRegisterEnabled, common.EmailVerificationEnabled, constant.GenerateDefaultToken
	common.RegisterEnabled, common.RegistrationCodeEnabled, common.PasswordRegisterEnabled, common.EmailVerificationEnabled, constant.GenerateDefaultToken = true, true, true, false, false
	t.Cleanup(func() {
		common.RegisterEnabled, common.RegistrationCodeEnabled, common.PasswordRegisterEnabled, common.EmailVerificationEnabled, constant.GenerateDefaultToken = oldRegister, oldGate, oldPassword, oldEmail, oldDefaultToken
	})
	// Existing accounts and auth state represent an installation before admission codes.
	var before int64
	require.NoError(t, model.DB.Model(&model.User{}).Count(&before).Error)
	for range 2 {
		require.NoError(t, model.DB.AutoMigrate(&model.RegistrationCode{}, &model.RegistrationCodeUse{}))
	}
	var after int64
	require.NoError(t, model.DB.Model(&model.User{}).Count(&after).Error)
	assert.Equal(t, before, after)
	code := &model.RegistrationCode{Code: "shared-admission-code", Remark: "Open weekend", Enabled: true, MaxUses: 2}
	require.NoError(t, model.DB.Create(code).Error)
	return code
}

func registrationRequest(t *testing.T, method, path, body string, cookie *http.Cookie, handler gin.HandlerFunc) *httptest.ResponseRecorder {
	t.Helper()
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(method, path, strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	if cookie != nil {
		c.Request.AddCookie(cookie)
	}
	handler(c)
	return response
}

func registrationProof(t *testing.T, code string) (*http.Cookie, int64) {
	t.Helper()
	body, err := common.Marshal(map[string]string{"code": code})
	require.NoError(t, err)
	response := registrationRequest(t, "POST", "/api/registration-code/verify", string(body), nil, VerifyRegistrationCode)
	var result struct {
		Success bool `json:"success"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
	require.True(t, result.Success, response.Body.String())
	var proof *http.Cookie
	for _, cookie := range response.Result().Cookies() {
		if cookie.Name == registrationTicketCookie && cookie.Value != "" {
			proof = cookie
		}
	}
	require.NotNil(t, proof)
	assert.True(t, proof.HttpOnly)
	assert.Equal(t, http.SameSiteLaxMode, proof.SameSite)
	flow, err := model.GetAuthFlow(proof.Value, model.AuthFlowMatch{Purpose: model.AuthFlowPurposeRegistrationTicket})
	require.NoError(t, err)
	return proof, flow.Id
}

func TestRegistrationCodePasswordSharedCapacityAndReplay(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	first, _ := registrationProof(t, code.Code)
	second, _ := registrationProof(t, code.Code)
	third, _ := registrationProof(t, code.Code)
	var stored model.RegistrationCode
	require.NoError(t, model.DB.First(&stored, code.Id).Error)
	assert.Zero(t, stored.UsedCount, "checking tickets must not spend capacity")
	for index, tc := range []struct {
		cookie  *http.Cookie
		success bool
	}{{nil, false}, {first, true}, {first, false}, {second, true}, {third, false}} {
		response := registrationRequest(t, "POST", "/api/user/register", fmt.Sprintf(`{"username":"ticket-user-%d","password":"strong-password"}`, index), tc.cookie, Register)
		var result struct {
			Success bool   `json:"success"`
			Code    string `json:"code"`
		}
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
		assert.Equal(t, tc.success, result.Success, response.Body.String())
		if !tc.success {
			assert.Equal(t, "REGISTRATION_TICKET_INVALID", result.Code)
		}
	}
	require.NoError(t, model.DB.First(&stored, code.Id).Error)
	assert.Equal(t, 2, stored.UsedCount)
	var uses []model.RegistrationCodeUse
	require.NoError(t, model.DB.Where("code_id = ?", code.Id).Find(&uses).Error)
	require.Len(t, uses, 2)
	assert.Equal(t, "ticket-user-1", uses[0].Username)
	assert.Equal(t, "ticket-user-3", uses[1].Username)
}

func TestRegistrationCodeRechecksLifecycleAndRollsBackFailures(t *testing.T) {
	for _, condition := range []string{"disabled", "not_started", "expired_code", "exhausted", "expired_proof", "closed", "deleted"} {
		t.Run(condition, func(t *testing.T) {
			code := setupRegistrationCodeTest(t)
			_, ticketID := registrationProof(t, code.Code)
			switch condition {
			case "disabled":
				require.NoError(t, model.DB.Model(code).Update("enabled", false).Error)
			case "not_started":
				require.NoError(t, model.DB.Model(code).Update("starts_at", time.Now().Add(time.Hour).Unix()).Error)
			case "expired_code":
				require.NoError(t, model.DB.Model(code).Update("expires_at", time.Now().Unix()).Error)
			case "exhausted":
				require.NoError(t, model.DB.Model(code).Update("used_count", code.MaxUses).Error)
			case "expired_proof":
				require.NoError(t, model.DB.Model(&model.AuthFlow{}).Where("id = ?", ticketID).Update("expires_at", time.Now().Add(-time.Second)).Error)
			case "closed":
				common.RegisterEnabled = false
			case "deleted":
				require.NoError(t, model.DeleteRegistrationCode(code.Id))
			}
			user := &model.User{Username: "rejected-user"}
			err := model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, ticketID) })
			require.ErrorIs(t, err, model.ErrRegistrationTicketInvalid)
			var count int64
			require.NoError(t, model.DB.Model(&model.User{}).Where("username = ?", user.Username).Count(&count).Error)
			assert.Zero(t, count)
			var flow model.AuthFlow
			require.NoError(t, model.DB.First(&flow, ticketID).Error)
			assert.Nil(t, flow.ConsumedAt, "failed registration must leave the proof unspent")
		})
	}
	t.Run("failed_account_can_retry_without_spending", func(t *testing.T) {
		code := setupRegistrationCodeTest(t)
		_, ticketID := registrationProof(t, code.Code)
		user := &model.User{Username: "enrollment-user"}
		require.Error(t, model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, ticketID) }))
		require.NoError(t, model.DB.First(code, code.Id).Error)
		assert.Zero(t, code.UsedCount)
		user = &model.User{Username: "retry-user"}
		require.NoError(t, model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, ticketID) }))
		require.NoError(t, model.DB.First(code, code.Id).Error)
		assert.Equal(t, 1, code.UsedCount)
	})
	t.Run("gate_disabled_preserves_public_registration", func(t *testing.T) {
		setupRegistrationCodeTest(t)
		common.RegistrationCodeEnabled = false
		user := &model.User{Username: "open-registration"}
		require.NoError(t, model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, 0) }))
		common.RegisterEnabled = false
		user = &model.User{Username: "closed-registration"}
		require.ErrorIs(t, model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, 0) }), model.ErrRegistrationTicketInvalid)
	})
}

func TestRegistrationCodeConcurrentLastPlace(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	require.NoError(t, model.DB.Model(code).Update("max_uses", 1).Error)
	_, ticketA := registrationProof(t, code.Code)
	_, ticketB := registrationProof(t, code.Code)
	start := make(chan struct{})
	results := make(chan error, 2)
	var wait sync.WaitGroup
	for index, ticket := range []int64{ticketA, ticketB} {
		wait.Go(func() {
			<-start
			user := &model.User{Username: fmt.Sprintf("concurrent-%d", index)}
			results <- model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, ticket) })
		})
	}
	close(start)
	wait.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		}
	}
	assert.Equal(t, 1, successes)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
	var count int64
	require.NoError(t, model.DB.Model(&model.RegistrationCodeUse{}).Where("code_id = ?", code.Id).Count(&count).Error)
	assert.EqualValues(t, 1, count)
}

type registrationOAuthProvider struct {
	authFlowTestOAuthProvider
	existing *model.User
}

func (p *registrationOAuthProvider) IsUserIDTaken(string) bool { return p.existing != nil }
func (p *registrationOAuthProvider) FillUserByProviderID(user *model.User, _ string) error {
	*user = *p.existing
	return nil
}

func TestRegistrationCodeOAuthNewAndExistingAccounts(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	cookie, ticketID := registrationProof(t, code.Code)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("GET", "/api/oauth/test", nil)
	c.Request.AddCookie(cookie)
	provider := &registrationOAuthProvider{}
	_, err := findOrCreateOAuthUser(c, provider, &oauth.OAuthUser{ProviderUserID: "new-oauth-user", Username: "oauth-ticket-user"}, "")
	require.ErrorIs(t, err, model.ErrRegistrationTicketInvalid)
	c.Set("registration_ticket_id", ticketID)
	user, err := findOrCreateOAuthUser(c, provider, &oauth.OAuthUser{ProviderUserID: "new-oauth-user", Username: "oauth-ticket-user"}, "")
	require.NoError(t, err)
	assert.Positive(t, user.Id)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
	// Existing identities may log in without proof, even when public registration is closed.
	provider.existing = user
	common.RegisterEnabled = false
	c.Set("registration_ticket_id", int64(0))
	existing, err := findOrCreateOAuthUser(c, provider, &oauth.OAuthUser{ProviderUserID: "new-oauth-user"}, "")
	require.NoError(t, err)
	assert.Equal(t, user.Id, existing.Id)
}

func TestRegistrationCodeManagementPreservesHistory(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	_, ticketID := registrationProof(t, code.Code)
	user := &model.User{Username: "history-user"}
	require.NoError(t, model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, ticketID) }))
	require.ErrorIs(t, model.DeleteRegistrationCode(code.Id), model.ErrRegistrationTicketInvalid)
	copy := *code
	copy.MaxUses = 0
	require.ErrorIs(t, model.UpdateRegistrationCode(&copy), model.ErrRegistrationTicketInvalid)
	code.Enabled = false
	code.MaxUses = 5
	require.NoError(t, model.UpdateRegistrationCode(code))
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.False(t, code.Enabled)
	assert.Equal(t, 1, code.UsedCount)
	assert.Equal(t, 5, code.MaxUses)
	require.NoError(t, model.DB.Create(&model.RegistrationCode{Code: "unused", Enabled: true, MaxUses: 1}).Error)
	var unused model.RegistrationCode
	require.NoError(t, model.DB.Where("code = ?", "unused").First(&unused).Error)
	require.NoError(t, model.DeleteRegistrationCode(unused.Id))
}

func TestRegistrationCodeVerificationRejectsInvalidKeysAndCrossSite(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	for _, value := range []string{"", "unknown-code", strings.Repeat("x", 65)} {
		body, err := common.Marshal(map[string]string{"code": value})
		require.NoError(t, err)
		response := registrationRequest(t, "POST", "/api/registration-code/verify", string(body), nil, VerifyRegistrationCode)
		assert.Contains(t, response.Body.String(), `"success":false`)
	}
	response := registrationRequest(t, "POST", "/api/registration-code/verify", `{"code":"`+code.Code+`"}`, nil, func(c *gin.Context) {
		c.Request.Header.Set("Sec-Fetch-Site", "cross-site")
		VerifyRegistrationCode(c)
	})
	assert.Equal(t, http.StatusForbidden, response.Code)
}

func TestRegistrationCodeWeChatRequiresTicketOnlyForNewAccounts(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	oldEnabled, oldAddress, oldToken := common.WeChatAuthEnabled, common.WeChatServerAddress, common.WeChatServerToken
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "test-wechat-service", r.Header.Get("Authorization"))
		_, err := w.Write([]byte(`{"success":true,"data":"new-wechat-identity"}`))
		assert.NoError(t, err)
	}))
	t.Cleanup(func() {
		server.Close()
		common.WeChatAuthEnabled, common.WeChatServerAddress, common.WeChatServerToken = oldEnabled, oldAddress, oldToken
	})
	common.WeChatAuthEnabled, common.WeChatServerAddress, common.WeChatServerToken = true, server.URL, "test-wechat-service"
	response := registrationRequest(t, "GET", "/api/oauth/wechat?code=verified", "", nil, WeChatAuth)
	assert.Contains(t, response.Body.String(), `"REGISTRATION_TICKET_INVALID"`)
	proof, _ := registrationProof(t, code.Code)
	response = registrationRequest(t, "GET", "/api/oauth/wechat?code=verified", "", proof, WeChatAuth)
	assert.Contains(t, response.Body.String(), `"success":true`)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
	common.RegisterEnabled = false
	response = registrationRequest(t, "GET", "/api/oauth/wechat?code=verified", "", nil, WeChatAuth)
	assert.Contains(t, response.Body.String(), `"success":true`)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
}

func TestRegistrationCodeOAuthBindsTicketToStartedFlow(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	proof, ticketID := registrationProof(t, code.Code)
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest("GET", "/api/oauth/test", nil)
	c.Request.AddCookie(proof)
	payload, err := common.Marshal(oauthFlowPayload{RegistrationTicketID: ticketID + 1})
	require.NoError(t, err)
	handleOAuthLogin(c, &registrationOAuthProvider{}, &oauth.OAuthUser{ProviderUserID: "mismatched-ticket-user"}, &model.AuthFlow{Payload: string(payload)})
	assert.Contains(t, response.Body.String(), `"REGISTRATION_TICKET_INVALID"`)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Zero(t, code.UsedCount)
	// Unrelated authentication ceremonies cannot serve as admission tickets.
	token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{Purpose: model.AuthFlowPurposeOAuth, ExpiresAt: time.Now().Add(time.Minute)})
	require.NoError(t, err)
	c.Request = httptest.NewRequest("GET", "/api/oauth/test", nil)
	c.Request.AddCookie(&http.Cookie{Name: registrationTicketCookie, Value: token})
	assert.Zero(t, registrationTicketID(c))
}

func TestRegistrationCodeManagementRequiresRootAndValidatesInput(t *testing.T) {
	setupRegistrationCodeTest(t)
	router := gin.New()
	router.GET("/api/registration-code/", middleware.RootAuth(), GetRegistrationCodes)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest("GET", "/api/registration-code/", nil))
	assert.Equal(t, http.StatusUnauthorized, response.Code)
	var user model.User
	require.NoError(t, model.DB.Where("username = ?", "enrollment-user").First(&user).Error)
	bundle, err := service.CreateLoginSession(user.Id, "password", "127.0.0.1", "registration-admin-test")
	require.NoError(t, err)
	request := httptest.NewRequest("GET", "/api/registration-code/", nil)
	request.Header.Set("Authorization", "Bearer "+bundle.AccessToken)
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request)
	assert.Equal(t, http.StatusForbidden, response.Code)
	require.NoError(t, model.DB.Model(&user).Update("role", common.RoleRootUser).Error)
	require.NoError(t, model.PublishUserAuthCache(user.Id))
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request.Clone(request.Context()))
	assert.Equal(t, http.StatusOK, response.Code)
	assert.Contains(t, response.Body.String(), `"shared-admission-code"`)
	for _, body := range []string{
		`{"max_uses":0}`, `{"max_uses":1000001}`, `{"max_uses":10,"count":101}`, `{"max_uses":10,"starts_at":-1}`, `{"max_uses":10,"starts_at":20,"expires_at":10}`,
	} {
		response := registrationRequest(t, "POST", "/api/registration-code/", body, nil, SaveRegistrationCode)
		assert.Contains(t, response.Body.String(), `"success":false`)
	}
}

func TestRegistrationCodeBatchCreateAndAuditsExcludeSecrets(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	response := registrationRequest(t, "POST", "/api/registration-code/", `{"remark":"Public opening","enabled":true,"max_uses":20,"count":3}`, nil, func(c *gin.Context) {
		c.Set("id", 1)
		c.Set("role", common.RoleRootUser)
		SaveRegistrationCode(c)
	})
	var result struct {
		Success bool                     `json:"success"`
		Data    []model.RegistrationCode `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
	require.True(t, result.Success, response.Body.String())
	require.Len(t, result.Data, 3)
	keys := map[string]bool{}
	for _, item := range result.Data {
		assert.Len(t, item.Code, 32)
		assert.False(t, keys[item.Code])
		keys[item.Code] = true
		assert.Equal(t, 20, item.MaxUses)
		assert.True(t, item.Enabled)
		assert.Zero(t, item.UsedCount)
	}
	proof, _ := registrationProof(t, code.Code)
	var audits []model.AuditLog
	require.NoError(t, model.LOG_DB.Find(&audits).Error)
	require.NotEmpty(t, audits)
	verified := audits[len(audits)-1]
	assert.Equal(t, model.AuditAuthMethodAnonymous, verified.AuthMethod)
	assert.Equal(t, model.AuditCategorySecurity, verified.Category)
	assert.Zero(t, verified.ActorRole)
	assert.True(t, verified.Success)
	encoded, err := common.Marshal(audits)
	require.NoError(t, err)
	for _, secret := range []string{proof.Value, code.Code, result.Data[0].Code} {
		assert.NotContains(t, string(encoded), secret)
	}
}

func TestRegistrationCodeSchemaPreservesUsesAndUniqueKeysOnRestart(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	_, ticketID := registrationProof(t, code.Code)
	user := &model.User{Username: "migration-ticket-user"}
	require.NoError(t, model.DB.Transaction(func(tx *gorm.DB) error { return user.RegisterWithTicketTx(tx, 0, ticketID) }))
	for range 2 {
		require.NoError(t, model.DB.AutoMigrate(&model.RegistrationCode{}, &model.RegistrationCodeUse{}))
	}
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
	var use model.RegistrationCodeUse
	require.NoError(t, model.DB.Where("user_id = ?", user.Id).First(&use).Error)
	assert.Equal(t, code.Id, use.CodeId)
	assert.Equal(t, user.Username, use.Username)
	duplicateCode := &model.RegistrationCode{Code: code.Code, MaxUses: 1}
	require.Error(t, model.DB.Create(duplicateCode).Error)
	duplicateUse := &model.RegistrationCodeUse{CodeId: code.Id + 1, UserId: user.Id, Username: user.Username}
	require.Error(t, model.DB.Create(duplicateUse).Error)
}

func TestRegistrationCodeCustomOAuthBindingFailureDoesNotSpendTicket(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	_, ticketID := registrationProof(t, code.Code)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Set("registration_ticket_id", ticketID)
	// A provider configuration with no ID fails binding after account insertion.
	// This protects rollback of the entire custom-provider registration transaction.
	provider := oauth.NewGenericOAuthProvider(&model.CustomOAuthProvider{Slug: "custom", Name: "Custom provider"})
	_, err := findOrCreateOAuthUser(c, provider, &oauth.OAuthUser{ProviderUserID: "custom-subject", Username: "custom-ticket-user"}, "")
	require.Error(t, err)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Zero(t, code.UsedCount)
	var count int64
	require.NoError(t, model.DB.Model(&model.User{}).Where("username = ?", "custom-ticket-user").Count(&count).Error)
	assert.Zero(t, count)
	provider = oauth.NewGenericOAuthProvider(&model.CustomOAuthProvider{Id: 7, Slug: "custom", Name: "Custom provider"})
	user, err := findOrCreateOAuthUser(c, provider, &oauth.OAuthUser{ProviderUserID: "custom-subject", Username: "custom-ticket-user"}, "")
	require.NoError(t, err)
	binding, err := model.GetUserOAuthBinding(user.Id, 7)
	require.NoError(t, err)
	assert.Equal(t, "custom-subject", binding.ProviderUserId)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
}

func TestRegistrationCodeRequiredBeforeRegistrationEmailsAndCredentialChecks(t *testing.T) {
	setupRegistrationCodeTest(t)
	for _, handler := range []gin.HandlerFunc{SendEmailVerification, Register} {
		response := registrationRequest(t, "POST", "/api/test", `{"username":"enrollment-user","password":"strong-password"}`, nil, handler)
		assert.Contains(t, response.Body.String(), `"REGISTRATION_TICKET_INVALID"`)
	}
}

func TestRegistrationCodeDefaultTokenFailureRollsBackRegistration(t *testing.T) {
	code := setupRegistrationCodeTest(t)
	constant.GenerateDefaultToken = true
	proof, ticketID := registrationProof(t, code.Code)
	// The fixture has no tokens table, so default credential persistence fails.
	response := registrationRequest(t, "POST", "/api/user/register", `{"username":"token-ticket-user","password":"strong-password"}`, proof, Register)
	assert.Contains(t, response.Body.String(), `"success":false`)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Zero(t, code.UsedCount)
	var count int64
	require.NoError(t, model.DB.Model(&model.User{}).Where("username = ?", "token-ticket-user").Count(&count).Error)
	assert.Zero(t, count)
	var flow model.AuthFlow
	require.NoError(t, model.DB.First(&flow, ticketID).Error)
	assert.Nil(t, flow.ConsumedAt)
	require.NoError(t, model.DB.AutoMigrate(&model.Token{}))
	response = registrationRequest(t, "POST", "/api/user/register", `{"username":"token-ticket-user","password":"strong-password"}`, proof, Register)
	assert.Contains(t, response.Body.String(), `"success":true`)
	require.NoError(t, model.DB.First(code, code.Id).Error)
	assert.Equal(t, 1, code.UsedCount)
	var user model.User
	require.NoError(t, model.DB.Where("username = ?", "token-ticket-user").First(&user).Error)
	var token model.Token
	require.NoError(t, model.DB.Where("user_id = ?", user.Id).First(&token).Error)
	assert.NotEmpty(t, token.Key)
}
