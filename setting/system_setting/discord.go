package system_setting

import (
	"errors"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

const maxDiscordRequiredRoles = 100

type DiscordSettings struct {
	Enabled            bool   `json:"enabled"`
	ClientId           string `json:"client_id"`
	ClientSecret       string `json:"client_secret"`
	GuildVerifyEnabled bool   `json:"guild_verify_enabled"`
	RequiredGuildId    string `json:"required_guild_id"`
	RequiredRoleIds    string `json:"required_role_ids"`
}

// 默认配置
var defaultDiscordSettings = DiscordSettings{}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("discord", &defaultDiscordSettings)
}

func GetDiscordSettings() *DiscordSettings {
	return &defaultDiscordSettings
}

func NormalizeDiscordSnowflakes(value string) (string, []string, error) {
	if strings.TrimSpace(value) == "" {
		return "", nil, nil
	}
	seen := make(map[string]struct{})
	ids := make([]string, 0)
	for item := range strings.SplitSeq(value, ",") {
		id := strings.TrimSpace(item)
		if id == "" {
			return "", nil, errors.New("Discord role IDs contain an empty item")
		}
		if _, err := strconv.ParseUint(id, 10, 64); err != nil || id == "0" || len(id) > 20 {
			return "", nil, errors.New("Discord role ID is not a valid snowflake")
		}
		if _, duplicate := seen[id]; duplicate {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
		if len(ids) > maxDiscordRequiredRoles {
			return "", nil, errors.New("too many Discord role IDs")
		}
	}
	return strings.Join(ids, ","), ids, nil
}

func (settings DiscordSettings) Validate() error {
	settings.RequiredGuildId = strings.TrimSpace(settings.RequiredGuildId)
	if settings.RequiredGuildId != "" {
		if _, err := strconv.ParseUint(settings.RequiredGuildId, 10, 64); err != nil || settings.RequiredGuildId == "0" || len(settings.RequiredGuildId) > 20 {
			return errors.New("Discord guild ID is not a valid snowflake")
		}
	}
	if settings.RequiredRoleIds != "" {
		if settings.RequiredGuildId == "" {
			return errors.New("Discord guild ID is required when role IDs are configured")
		}
		if _, _, err := NormalizeDiscordSnowflakes(settings.RequiredRoleIds); err != nil {
			return err
		}
	}
	if settings.GuildVerifyEnabled && settings.RequiredGuildId == "" {
		return errors.New("Discord guild ID is required when guild verification is enabled")
	}
	return nil
}
