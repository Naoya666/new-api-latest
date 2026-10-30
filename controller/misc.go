package controller

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/console_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
)

func TestStatus(c *gin.Context) {
	err := model.PingDB()
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"success": false,
			"message": "数据库连接失败",
		})
		return
	}
	// 获取HTTP统计信息
	httpStats := middleware.GetStats()
	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"message":    "Server is running",
		"http_stats": httpStats,
	})
	return
}

func GetStatus(c *gin.Context) {

	cs := console_setting.GetConsoleSetting()
	passkeySetting := system_setting.PasskeySettingsSnapshot()
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()

	legalSetting := system_setting.GetLegalSettings()

	data := gin.H{
		"global_api_ip_log_enabled":    common.OptionMap["GlobalApiIPLogEnabled"] == "true",
		"browser_review_enabled":       service.BrowserReviewEnabled(),
		"version":                      common.Version,
		"start_time":                   common.StartTime,
		"email_verification":           common.EmailVerificationEnabled,
		"github_oauth":                 common.GitHubOAuthEnabled,
		"github_client_id":             common.GitHubClientId,
		"discord_oauth":                system_setting.GetDiscordSettings().Enabled,
		"discord_client_id":            system_setting.GetDiscordSettings().ClientId,
		"discord_guild_verify_enabled": system_setting.GetDiscordSettings().GuildVerifyEnabled,
		"linuxdo_oauth":                common.LinuxDOOAuthEnabled,
		"linuxdo_client_id":            common.LinuxDOClientId,
		"linuxdo_minimum_trust_level":  common.LinuxDOMinimumTrustLevel,
		"telegram_oauth":               common.TelegramOAuthEnabled,
		"telegram_oauth_configured":    oauth.TelegramConfigurationError() == nil,
		"telegram_bot_name":            common.TelegramBotName,
		"theme":                        "default",
		"system_name":                  common.SystemName,
		"logo":                         common.Logo,
		"footer_html":                  common.Footer,
		"wechat_qrcode":                common.WeChatAccountQRCodeImageURL,
		"wechat_login":                 common.WeChatAuthEnabled,
		"server_address":               system_setting.ServerAddress,
		"turnstile_check":              common.TurnstileCheckEnabled,
		"turnstile_site_key":           common.TurnstileSiteKey,
		"docs_link":                    operation_setting.GetGeneralSetting().DocsLink,
		"quota_per_unit":               common.QuotaPerUnit,
		// 兼容旧前端：保留 display_in_currency，同时提供新的 quota_display_type
		"display_in_currency":           operation_setting.IsCurrencyDisplay(),
		"quota_display_type":            operation_setting.GetQuotaDisplayType(),
		"custom_currency_symbol":        operation_setting.GetGeneralSetting().CustomCurrencySymbol,
		"custom_currency_exchange_rate": operation_setting.GetGeneralSetting().CustomCurrencyExchangeRate,
		"enable_batch_update":           common.BatchUpdateEnabled,
		"enable_drawing":                common.DrawingEnabled,
		"enable_task":                   common.TaskEnabled,
		"enable_data_export":            common.DataExportEnabled,
		"data_export_default_time":      common.DataExportDefaultTime,
		"default_collapse_sidebar":      common.DefaultCollapseSidebar,
		"mj_notify_enabled":             setting.MjNotifyEnabled,
		"chats":                         setting.Chats,
		"demo_site_enabled":             operation_setting.DemoSiteEnabled,
		"self_use_mode_enabled":         operation_setting.SelfUseModeEnabled,
		"registration_code_enabled":     common.RegistrationCodeEnabled,
		"register_enabled":              common.RegisterEnabled,
		"password_login_enabled":        common.PasswordLoginEnabled,
		"password_register_enabled":     common.PasswordRegisterEnabled,
		"default_use_auto_group":        setting.DefaultUseAutoGroup,

		"password_login_encryption_enabled": common.PasswordLoginEncryptionEnabled,

		"usd_exchange_rate": operation_setting.USDExchangeRate,
		"price":             operation_setting.Price,
		"stripe_unit_price": setting.StripeUnitPrice,

		// 面板启用开关
		"api_info_enabled":      cs.ApiInfoEnabled,
		"uptime_kuma_enabled":   cs.UptimeKumaEnabled,
		"announcements_enabled": cs.AnnouncementsEnabled,
		"faq_enabled":           cs.FAQEnabled,

		// 模块管理配置
		"HeaderNavModules":    common.OptionMap["HeaderNavModules"],
		"SidebarModulesAdmin": common.OptionMap["SidebarModulesAdmin"],

		"oidc_enabled":                system_setting.GetOIDCSettings().Enabled,
		"oidc_client_id":              system_setting.GetOIDCSettings().ClientId,
		"oidc_authorization_endpoint": system_setting.GetOIDCSettings().AuthorizationEndpoint,
		"oidc_display_name":           system_setting.GetOIDCSettings().GetEffectiveDisplayName(),
		"passkey_login":               passkeySetting.Enabled,
		"passkey_display_name":        passkeySetting.RPDisplayName,
		"passkey_rp_id":               passkeySetting.EffectiveRPID(),
		"passkey_rp_ids":              passkeySetting.RelyingPartyIDs(),
		"passkey_allow_insecure":      passkeySetting.AllowInsecureOrigin,
		"passkey_user_verification":   passkeySetting.UserVerification,
		"passkey_attachment":          passkeySetting.AttachmentPreference,
		"setup":                       constant.Setup,
		"user_agreement_enabled":      legalSetting.UserAgreement != "",
		"privacy_policy_enabled":      legalSetting.PrivacyPolicy != "",
		"checkin_enabled":             operation_setting.GetCheckinSetting().Enabled,
	}

	// 根据启用状态注入可选内容
	if cs.ApiInfoEnabled {
		data["api_info"] = console_setting.GetApiInfo()
	}
	if cs.AnnouncementsEnabled {
		data["announcements"] = console_setting.GetAnnouncements()
	}
	if cs.FAQEnabled {
		data["faq"] = console_setting.GetFAQ()
	}

	// Add enabled custom OAuth providers
	customProviders := oauth.GetEnabledCustomProviders()
	if len(customProviders) > 0 {
		type CustomOAuthInfo struct {
			Id                    int    `json:"id"`
			Name                  string `json:"name"`
			Slug                  string `json:"slug"`
			Icon                  string `json:"icon"`
			ClientId              string `json:"client_id"`
			AuthorizationEndpoint string `json:"authorization_endpoint"`
			Scopes                string `json:"scopes"`
		}
		providersInfo := make([]CustomOAuthInfo, 0, len(customProviders))
		for _, p := range customProviders {
			config := p.GetConfig()
			providersInfo = append(providersInfo, CustomOAuthInfo{
				Id:                    config.Id,
				Name:                  config.Name,
				Slug:                  config.Slug,
				Icon:                  config.Icon,
				ClientId:              config.ClientId,
				AuthorizationEndpoint: config.AuthorizationEndpoint,
				Scopes:                config.Scopes,
			})
		}
		data["custom_oauth_providers"] = providersInfo
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    data,
	})
	return
}

func GetNotice(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	notice := common.OptionMap["Notice"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, notice)
}

func GetAbout(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	about := common.OptionMap["About"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, about)
}

func GetUserAgreement(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().UserAgreement)
}

func GetPrivacyPolicy(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().PrivacyPolicy)
}

func GetMidjourney(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    common.OptionMap["Midjourney"],
	})
	return
}

func GetHomePageContent(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	homePageContent := common.OptionMap["HomePageContent"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, homePageContent)
}

func SendEmailVerification(c *gin.Context) {
	if !common.RegisterEnabled || !common.PasswordRegisterEnabled {
		common.ApiErrorI18n(c, i18n.MsgUserRegisterDisabled)
		return
	}
	if common.RegistrationCodeEnabled && registrationTicketID(c) == 0 {
		writeRegistrationTicketError(c)
		return
	}
	email, err := service.ValidateAccountEmail(c.Query("email"))
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}

	if model.IsEmailAlreadyTaken(email) {
		common.ApiErrorI18n(c, i18n.MsgUserEmailAlreadyTaken)
		return
	}
	code := common.GenerateVerificationCode(6)
	common.RegisterVerificationCodeWithKey(email, code, common.EmailVerificationPurpose)
	subject := fmt.Sprintf("「投递给未来的一封信笺（Letter）」- %s邮箱验证", common.SystemName)
	content := fmt.Sprintf(`<div style="margin: 0; padding: 30px 15px; background: #faf4f7; font-family: 'Songti SC', 'STSong', 'SimSun', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <div style="max-width: 580px; margin: 0 auto; background: #fffdfa; border: 1px solid #ebdbe3; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(181, 70, 114, 0.08);">
    <div style="background: linear-gradient(135deg, #b54672 0%%, #d46f97 100%%); padding: 24px 28px; color: #ffffff;">
      <div style="font-size: 11px; letter-spacing: 2px; opacity: 0.9; text-transform: uppercase;">TOKI NO SHŪCHAKUEKI · LETTER</div>
      <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 600; letter-spacing: 0.5px;">投递给未来的一封信笺（Letter）</h1>
    </div>
    <div style="padding: 28px 28px 24px; line-height: 1.85; font-size: 15px; color: #382735;">
      <p style="margin: 0 0 16px; font-weight: 500;">致 漫长旅途中的旅人：</p>
      <p style="margin: 0 0 16px; color: #554452;">
        见字如晤。<br>
        你在「刻の終着駅」售票台办理乘车凭证时，寄来的邮箱验证信笺已妥善送达。<br>
        这是你在梦之寝所登记的验证码印记：
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <span style="display: inline-block; background: #fbf7f9; border: 2px dashed #b54672; color: #b54672; padding: 12px 32px; border-radius: 12px; font-size: 26px; font-weight: bold; letter-spacing: 8px;">
          %s
        </span>
      </div>
      <p style="margin: 0 0 24px; font-size: 12px; color: #9c8996;">
        ※ 本验证码将在 <strong>%d 分钟</strong> 内有效。如果不是本人操作，请忽略此信笺。
      </p>
      <div style="border-top: 1px dashed #ebdbe3; padding-top: 16px; text-align: right; color: #7f6a79; font-size: 13px;">
        <div style="font-weight: 600; color: #b54672;">梦之寝所的邮差 敬上</div>
        <div style="font-size: 12px; color: #a4919e; margin-top: 4px;">——《樱花萌放》· 刻の終着駅</div>
      </div>
    </div>
  </div>
</div>`, code, common.VerificationValidMinutes)
	err = common.SendEmailWithSender("梦之寝所的邮差", subject, email, content)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
	return
}

func SendPasswordResetEmail(c *gin.Context) {
	email := model.NormalizeEmail(c.Query("email"))
	if err := common.Validate.Var(email, "required,email"); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	if _, err := model.GetUniqueUserByEmail(email); err == nil {
		code := common.GenerateVerificationCode(0)
		common.RegisterVerificationCodeWithKey(email, code, common.PasswordResetPurpose)
		link := fmt.Sprintf("%s/user/reset?email=%s&token=%s", system_setting.ServerAddress, email, code)
		subject := fmt.Sprintf("「投递给未来的一封信笺（Letter）」- %s密码重置", common.SystemName)
		content := fmt.Sprintf(`<div style="margin: 0; padding: 30px 15px; background: #faf4f7; font-family: 'Songti SC', 'STSong', 'SimSun', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <div style="max-width: 580px; margin: 0 auto; background: #fffdfa; border: 1px solid #ebdbe3; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(181, 70, 114, 0.08);">
    <div style="background: linear-gradient(135deg, #b54672 0%%, #d46f97 100%%); padding: 24px 28px; color: #ffffff;">
      <div style="font-size: 11px; letter-spacing: 2px; opacity: 0.9; text-transform: uppercase;">TOKI NO SHŪCHAKUEKI · LETTER</div>
      <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 600; letter-spacing: 0.5px;">投递给未来的一封信笺（Letter）</h1>
    </div>
    <div style="padding: 28px 28px 24px; line-height: 1.85; font-size: 15px; color: #382735;">
      <p style="margin: 0 0 16px; font-weight: 500;">致 漫长旅途中的旅人：</p>
      <p style="margin: 0 0 16px; color: #554452;">
        见字如晤。<br>
        你在「刻の終着駅」候车室中遗落的通行印记，我们已妥善为你寻回。<br>
        这是一封自梦之寝所投递给未来的信笺，请收下这份开启记忆的钥匙：
      </p>
      <div style="text-align: center; margin: 28px 0;">
        <a href="%s" style="display: inline-block; background: #b54672; color: #ffffff; text-decoration: none; padding: 12px 36px; border-radius: 9999px; font-weight: 500; font-size: 15px; box-shadow: 0 4px 14px rgba(181, 70, 114, 0.35); letter-spacing: 0.5px;">
          登车重置密码（Reset Password）
        </a>
      </div>
      <p style="margin: 0 0 8px; font-size: 13px; color: #7f6a79;">
        若上述链接无法直接点击，请尝试复制下方凭证链接至浏览器中打开：
      </p>
      <p style="margin: 0 0 20px; font-size: 12px; word-break: break-all; background: #fbf7f9; padding: 12px 14px; border-radius: 8px; border: 1px dashed #dfc6d3; color: #b54672;">
        %s
      </p>
      <p style="margin: 0 0 24px; font-size: 12px; color: #9c8996;">
        ※ 本封信笺内的重置凭证将在 <strong>%d 分钟</strong> 内有效。若这并非你的祈愿，请任由它随风飘散，无需介怀。
      </p>
      <div style="border-top: 1px dashed #ebdbe3; padding-top: 16px; text-align: right; color: #7f6a79; font-size: 13px;">
        <div style="font-weight: 600; color: #b54672;">梦之寝所的邮差 敬上</div>
        <div style="font-size: 12px; color: #a4919e; margin-top: 4px;">——《樱花萌放》· 刻の終着駅</div>
      </div>
    </div>
  </div>
</div>`, link, link, common.VerificationValidMinutes)
		err := common.SendEmailWithSender("梦之寝所的邮差", subject, email, content)
		if err != nil {
			logger.LogError(c.Request.Context(), fmt.Sprintf("failed to send password reset email to %s: %s", email, err.Error()))
		}
	} else if err != nil && !errors.Is(err, model.ErrEmailNotFound) {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("skip password reset email for %s: %s", email, err.Error()))
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
}

type PasswordResetRequest struct {
	Email string `json:"email"`
	Token string `json:"token"`
}

func ResetPassword(c *gin.Context) {
	var req PasswordResetRequest
	err := json.NewDecoder(c.Request.Body).Decode(&req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	req.Email = model.NormalizeEmail(req.Email)
	if req.Email == "" || req.Token == "" {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	if !common.VerifyCodeWithKey(req.Email, req.Token, common.PasswordResetPurpose) {
		common.ApiErrorI18n(c, i18n.MsgUserPasswordResetLinkInvalid)
		return
	}
	password := common.GenerateVerificationCode(12)
	err = model.ResetUserPasswordByEmail(req.Email, password)
	if err != nil {
		if errors.Is(err, model.ErrEmailNotFound) || errors.Is(err, model.ErrEmailAmbiguous) {
			common.ApiErrorI18n(c, i18n.MsgUserPasswordResetLinkInvalid)
			return
		}
		common.ApiError(c, err)
		return
	}
	common.DeleteKey(req.Email, common.PasswordResetPurpose)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    password,
	})
	return
}
