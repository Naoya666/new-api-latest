package operation_setting

import (
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

const TokenLifecycleTimezone = "Asia/Shanghai"

// TokenSetting 令牌相关配置
type TokenSetting struct {
	MaxUserTokens             int    `json:"max_user_tokens"`             // 每用户最大令牌数量
	PeriodicExpirationEnabled bool   `json:"periodic_expiration_enabled"` // 是否定期失效用户 API 密钥
	PeriodicExpirationTime    string `json:"periodic_expiration_time"`    // 北京时间 HH:mm
	CreationIPRecordEnabled   bool   `json:"creation_ip_record_enabled"`  // 是否记录密钥创建 IP
}

// 默认配置
var tokenSetting = TokenSetting{
	MaxUserTokens:             1000, // 默认每用户最多 1000 个令牌
	PeriodicExpirationEnabled: false,
	PeriodicExpirationTime:    "12:00",
	CreationIPRecordEnabled:   false,
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("token_setting", &tokenSetting)
}

// GetTokenSetting 获取令牌配置
func GetTokenSetting() *TokenSetting {
	return &tokenSetting
}

// GetMaxUserTokens 获取每用户最大令牌数量
func GetMaxUserTokens() int {
	return GetTokenSetting().MaxUserTokens
}

func ValidatePeriodicExpirationTime(value string) error {
	if len(value) != len("12:00") {
		return errors.New("periodic expiration time must use HH:mm format")
	}
	parsed, err := time.Parse("15:04", value)
	if err != nil || parsed.Format("15:04") != value {
		return errors.New("periodic expiration time must use HH:mm format")
	}
	return nil
}

func tokenLifecycleLocation() (*time.Location, error) {
	location, err := time.LoadLocation(TokenLifecycleTimezone)
	if err != nil {
		return nil, fmt.Errorf("load token lifecycle timezone: %w", err)
	}
	return location, nil
}

// TokenExpirationBoundary returns the most recent configured boundary at or
// before now. The date is the boundary's calendar date in Asia/Shanghai.
func TokenExpirationBoundary(now time.Time) (time.Time, string, error) {
	setting := GetTokenSetting()
	if err := ValidatePeriodicExpirationTime(setting.PeriodicExpirationTime); err != nil {
		return time.Time{}, "", err
	}
	location, err := tokenLifecycleLocation()
	if err != nil {
		return time.Time{}, "", err
	}
	clock, _ := time.Parse("15:04", setting.PeriodicExpirationTime)
	localNow := now.In(location)
	boundary := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), clock.Hour(), clock.Minute(), 0, 0, location)
	if boundary.After(localNow) {
		boundary = boundary.AddDate(0, 0, -1)
	}
	return boundary, boundary.Format(time.DateOnly), nil
}

func TokenExpirationCycle(cycleDate string) (time.Time, time.Time, error) {
	if err := ValidatePeriodicExpirationTime(GetTokenSetting().PeriodicExpirationTime); err != nil {
		return time.Time{}, time.Time{}, err
	}
	location, err := tokenLifecycleLocation()
	if err != nil {
		return time.Time{}, time.Time{}, err
	}
	date, err := time.ParseInLocation(time.DateOnly, cycleDate, location)
	if err != nil || date.Format(time.DateOnly) != cycleDate {
		return time.Time{}, time.Time{}, errors.New("cycle must use YYYY-MM-DD format")
	}
	clock, _ := time.Parse("15:04", GetTokenSetting().PeriodicExpirationTime)
	start := time.Date(date.Year(), date.Month(), date.Day(), clock.Hour(), clock.Minute(), 0, 0, location)
	return start, start.AddDate(0, 0, 1), nil
}
