package model

import (
	"os"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestUserCheckinEnforcesThresholdAndAtomicSingleReward(t *testing.T) {
	truncateTables(t)
	settings := operation_setting.GetCheckinSetting()
	previous := *settings
	*settings = operation_setting.CheckinSetting{Enabled: true, MinQuota: 10, MaxQuota: 10, QuotaThreshold: 100, Timezone: "Asia/Shanghai"}
	t.Cleanup(func() { *settings = previous })

	for _, test := range []struct {
		name        string
		quota       int
		wantErr     error
		wantQuota   int
		wantRecords int64
	}{
		{name: "below threshold", quota: 99, wantQuota: 109, wantRecords: 1},
		{name: "at threshold", quota: 100, wantErr: ErrCheckinQuotaIneligible, wantQuota: 100},
		{name: "above threshold", quota: 101, wantErr: ErrCheckinQuotaIneligible, wantQuota: 101},
	} {
		t.Run(test.name, func(t *testing.T) {
			username := "checkin-" + test.name
			user := User{Username: username, Password: "password", Quota: test.quota, AffCode: username}
			require.NoError(t, DB.Create(&user).Error)
			_, err := UserCheckin(user.Id)
			assert.ErrorIs(t, err, test.wantErr)
			require.NoError(t, DB.First(&user, user.Id).Error)
			assert.Equal(t, test.wantQuota, user.Quota)
			var count int64
			require.NoError(t, DB.Model(&Checkin{}).Where("user_id = ?", user.Id).Count(&count).Error)
			assert.Equal(t, test.wantRecords, count)
		})
	}

	user := User{Username: "checkin-concurrent", Password: "password", Quota: 0, AffCode: "checkin-concurrent"}
	require.NoError(t, DB.Create(&user).Error)
	results := make(chan error, 2)
	var group sync.WaitGroup
	for range 2 {
		group.Go(func() {
			_, err := UserCheckin(user.Id)
			results <- err
		})
	}
	group.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		}
	}
	assert.Equal(t, 1, successes)
	require.NoError(t, DB.First(&user, user.Id).Error)
	assert.Equal(t, 10, user.Quota)
}

func TestGongyiUpgradeDatabaseMatrix(t *testing.T) {
	driver, dsn := os.Getenv("NEWAPI_UPGRADE_MATRIX_DRIVER"), os.Getenv("NEWAPI_UPGRADE_MATRIX_DSN")
	if driver == "" || dsn == "" {
		t.Skip("database matrix environment is not configured")
	}
	var (
		db           *gorm.DB
		err          error
		databaseType common.DatabaseType
	)
	switch driver {
	case "sqlite":
		db, err = gorm.Open(sqlite.Open(dsn), &gorm.Config{})
		databaseType = common.DatabaseTypeSQLite
	case "mysql":
		db, err = gorm.Open(mysql.Open(dsn), &gorm.Config{})
		databaseType = common.DatabaseTypeMySQL
	case "postgres":
		db, err = gorm.Open(postgres.Open(dsn), &gorm.Config{})
		databaseType = common.DatabaseTypePostgreSQL
	default:
		t.Fatalf("unsupported matrix driver %q", driver)
	}
	require.NoError(t, err)
	previousDB, previousLogDB, previousType := DB, LOG_DB, common.MainDatabaseType()
	DB, LOG_DB = db, db
	common.SetMainDatabaseType(databaseType)
	t.Cleanup(func() {
		DB, LOG_DB = previousDB, previousLogDB
		common.SetMainDatabaseType(previousType)
	})

	for _, table := range []any{&ExternalIdentityClaim{}, &Checkin{}, &legacyCheckinLog{}, &Option{}, &User{}} {
		_ = db.Migrator().DropTable(table)
	}
	// Fresh install and repeated startup.
	require.NoError(t, db.AutoMigrate(&User{}, &ExternalIdentityClaim{}, &Checkin{}, &Option{}))
	require.NoError(t, InitializeExternalIdentityClaims())
	require.NoError(t, MigrateGongyiUpgradeData())
	require.NoError(t, InitializeExternalIdentityClaims())
	require.NoError(t, MigrateGongyiUpgradeData())

	// Representative legacy upgrade with both Discord ownership and check-in history.
	require.NoError(t, db.AutoMigrate(&legacyCheckinLog{}))
	user := User{Username: "matrix-user", Password: "password", AffCode: "matrix-user", DiscordId: "123456789012345678"}
	require.NoError(t, db.Create(&user).Error)
	require.NoError(t, db.Create(&Option{Key: "checkin.reward_quota", Value: "500000"}).Error)
	require.NoError(t, db.Create(&legacyCheckinLog{UserId: user.Id, RewardQuota: 500000, CheckinDate: "2026-02-28", CreatedAt: time.Unix(1772236800, 0)}).Error)
	require.NoError(t, InitializeExternalIdentityClaims())
	require.NoError(t, MigrateGongyiUpgradeData())
	require.NoError(t, InitializeExternalIdentityClaims())
	require.NoError(t, MigrateGongyiUpgradeData())

	var claim ExternalIdentityClaim
	require.NoError(t, db.Where("provider = ? AND subject = ?", ExternalIdentityProviderDiscord, user.DiscordId).First(&claim).Error)
	var records int64
	require.NoError(t, db.Model(&Checkin{}).Where("user_id = ?", user.Id).Count(&records).Error)
	assert.Equal(t, int64(1), records)
}

func TestMigrateGongyiUpgradeDataIsIdempotentAndPreservesNewOptions(t *testing.T) {
	truncateTables(t)
	user := User{Username: "legacy-checkin", Password: "password", AffCode: "legacy-checkin"}
	require.NoError(t, DB.Create(&user).Error)
	require.NoError(t, DB.Create(&Option{Key: "checkin.reward_quota", Value: "500000"}).Error)
	require.NoError(t, DB.Create(&Option{Key: "checkin.quota_threshold", Value: "1000000"}).Error)
	require.NoError(t, DB.Create(&Option{Key: "checkin_setting.max_quota", Value: "750000"}).Error)
	require.NoError(t, DB.Create(&legacyCheckinLog{UserId: user.Id, RewardQuota: 500000, CheckinDate: "2026-02-28", CreatedAt: time.Unix(1772236800, 0)}).Error)

	require.NoError(t, MigrateGongyiUpgradeData())
	require.NoError(t, MigrateGongyiUpgradeData())

	var options []Option
	require.NoError(t, DB.Where("key IN ?", []string{"checkin_setting.min_quota", "checkin_setting.max_quota", "checkin_setting.quota_threshold"}).Find(&options).Error)
	values := make(map[string]string, len(options))
	for _, option := range options {
		values[option.Key] = option.Value
	}
	assert.Equal(t, "500000", values["checkin_setting.min_quota"])
	assert.Equal(t, "750000", values["checkin_setting.max_quota"])
	assert.Equal(t, "1000000", values["checkin_setting.quota_threshold"])
	var records []Checkin
	require.NoError(t, DB.Find(&records).Error)
	require.Len(t, records, 1)
	assert.Equal(t, 500000, records[0].QuotaAwarded)
}

func TestCalculateCheckinFortune(t *testing.T) {
	// Standard 80~90
	tier, title, text := CalculateCheckinFortune(89, 80, 90)
	assert.Equal(t, "great", tier)
	assert.Equal(t, "大吉", title)
	assert.Equal(t, "仿佛碰到了黑猫的尾巴，空气中弥漫着热巧克力的甜香。", text)

	tier, title, text = CalculateCheckinFortune(85, 80, 90)
	assert.Equal(t, "medium", tier)
	assert.Equal(t, "中吉", title)
	assert.Equal(t, "夜行电车平稳前行，车窗外能隐约望见萌放的樱花。", text)

	tier, title, text = CalculateCheckinFortune(81, 80, 90)
	assert.Equal(t, "small", tier)
	assert.Equal(t, "小吉", title)
	assert.Equal(t, "呜~好像被坏孩子诅咒了呢，继续加油吧！", text)
}

func TestGetCheckinLeaderboard(t *testing.T) {
	truncateTables(t)
	settings := operation_setting.GetCheckinSetting()
	*settings = operation_setting.CheckinSetting{
		Enabled:        true,
		MinQuota:       80,
		MaxQuota:       90,
		QuotaThreshold: 1000000,
		Timezone:       "Asia/Shanghai",
	}

	loc, err := time.LoadLocation("Asia/Shanghai")
	require.NoError(t, err)
	now := time.Now().In(loc)
	today := now.Format("2006-01-02")
	yesterday := now.AddDate(0, 0, -1).Format("2006-01-02")
	twoDaysAgo := now.AddDate(0, 0, -2).Format("2006-01-02")

	// Create users
	u1 := User{Username: "lucky_alice", DisplayName: "爱丽丝", Password: "password", AffCode: "aff_alice"}
	u2 := User{Username: "early_bob", DisplayName: "鲍勃", Password: "password", AffCode: "aff_bob"}
	u3 := User{Username: "streak_charlie", DisplayName: "查理", Password: "password", AffCode: "aff_charlie"}
	require.NoError(t, DB.Create(&u1).Error)
	require.NoError(t, DB.Create(&u2).Error)
	require.NoError(t, DB.Create(&u3).Error)

	// Checkins:
	// u1: today, quota 89, created_at now.Unix() - 100
	// u2: today, quota 82, created_at now.Unix() - 500 (earliest)
	// u3: twoDaysAgo, yesterday, today (3-day streak), quota 85, created_at now.Unix() - 200
	require.NoError(t, DB.Create(&Checkin{UserId: u1.Id, CheckinDate: today, QuotaAwarded: 89, CreatedAt: now.Unix() - 100}).Error)
	require.NoError(t, DB.Create(&Checkin{UserId: u2.Id, CheckinDate: today, QuotaAwarded: 82, CreatedAt: now.Unix() - 500}).Error)
	require.NoError(t, DB.Create(&Checkin{UserId: u3.Id, CheckinDate: twoDaysAgo, QuotaAwarded: 85, CreatedAt: now.Unix() - 172800}).Error)
	require.NoError(t, DB.Create(&Checkin{UserId: u3.Id, CheckinDate: yesterday, QuotaAwarded: 85, CreatedAt: now.Unix() - 86400}).Error)
	require.NoError(t, DB.Create(&Checkin{UserId: u3.Id, CheckinDate: today, QuotaAwarded: 85, CreatedAt: now.Unix() - 200}).Error)

	data, err := GetCheckinLeaderboard(u1.Id)
	require.NoError(t, err)
	require.NotNil(t, data)

	// UserReport for u1
	assert.True(t, data.UserReport.CheckedInToday)
	assert.Equal(t, 89, data.UserReport.TodayQuota)
	assert.Equal(t, 1, data.UserReport.TodayRank)
	assert.Equal(t, 3, data.UserReport.TodayTotalUsers)
	assert.Equal(t, 100, data.UserReport.BeatPercentage) // 1st out of 3 -> beats 2/2 = 100%
	assert.Equal(t, "great", data.UserReport.FortuneTier)
	assert.Equal(t, "大吉", data.UserReport.FortuneTitle)

	// Top Lucky: 1st is u1 (89), 2nd is u3 (85), 3rd is u2 (82)
	require.Len(t, data.TopLucky, 3)
	assert.Equal(t, u1.Id, data.TopLucky[0].UserId)
	assert.Equal(t, "爱丽丝", data.TopLucky[0].DisplayName)
	assert.Equal(t, 89, data.TopLucky[0].QuotaAwarded)
	assert.Equal(t, u3.Id, data.TopLucky[1].UserId)
	assert.Equal(t, u2.Id, data.TopLucky[2].UserId)

	// Early Bird: 1st is u2 (-500), 2nd is u3 (-200), 3rd is u1 (-100)
	require.Len(t, data.EarlyBird, 3)
	assert.Equal(t, u2.Id, data.EarlyBird[0].UserId)
	assert.Equal(t, "鲍勃", data.EarlyBird[0].DisplayName)
	assert.Equal(t, u3.Id, data.EarlyBird[1].UserId)
	assert.Equal(t, u1.Id, data.EarlyBird[2].UserId)

	// Stamp Masters: u3 has 3-day streak
	require.NotEmpty(t, data.StampMasters)
	assert.Equal(t, u3.Id, data.StampMasters[0].UserId)
	assert.Equal(t, 3, data.StampMasters[0].Streak)
}

