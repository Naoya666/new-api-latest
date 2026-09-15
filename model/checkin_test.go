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
