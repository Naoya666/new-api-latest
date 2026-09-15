package operation_setting

import (
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

// CheckinSetting 签到功能配置
type CheckinSetting struct {
	Enabled        bool   `json:"enabled"`         // 是否启用签到功能
	MinQuota       int    `json:"min_quota"`       // 签到最小额度奖励
	MaxQuota       int    `json:"max_quota"`       // 签到最大额度奖励
	QuotaThreshold int    `json:"quota_threshold"` // 仅余额严格低于此值时允许签到
	Timezone       string `json:"timezone"`        // 签到日期使用的 IANA 时区
}

// 默认配置
var checkinSetting = CheckinSetting{
	Enabled:        false, // 默认关闭
	MinQuota:       1000,  // 默认最小额度 1000 (约 0.002 USD)
	MaxQuota:       10000, // 默认最大额度 10000 (约 0.02 USD)
	QuotaThreshold: 1000000,
	Timezone:       "Asia/Shanghai",
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("checkin_setting", &checkinSetting)
}

// GetCheckinSetting 获取签到配置
func GetCheckinSetting() *CheckinSetting {
	return &checkinSetting
}

// IsCheckinEnabled 是否启用签到功能
func IsCheckinEnabled() bool {
	return checkinSetting.Enabled
}

// GetCheckinQuotaRange 获取签到额度范围
func GetCheckinQuotaRange() (min, max int) {
	return checkinSetting.MinQuota, checkinSetting.MaxQuota
}

func (setting CheckinSetting) Validate() error {
	if setting.MinQuota < 0 || setting.MaxQuota < setting.MinQuota {
		return errors.New("check-in quota range is invalid")
	}
	if setting.QuotaThreshold <= 0 {
		return errors.New("check-in quota threshold must be greater than zero")
	}
	if _, err := time.LoadLocation(setting.Timezone); err != nil {
		return fmt.Errorf("check-in timezone is invalid: %w", err)
	}
	return nil
}
