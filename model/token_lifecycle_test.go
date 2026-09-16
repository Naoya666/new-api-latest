package model

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/glebarez/sqlite"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

type tokenLifecycleLegacyToken struct {
	Id          int            `gorm:"primaryKey"`
	UserId      int            `gorm:"index"`
	Key         string         `gorm:"type:varchar(128);uniqueIndex"`
	CreatedTime int64          `gorm:"bigint"`
	DeletedAt   gorm.DeletedAt `gorm:"index"`
}

func (tokenLifecycleLegacyToken) TableName() string { return "tokens" }

func runTokenPeriodicExpirationAndRiskEvidence(t *testing.T, db *gorm.DB) {
	t.Helper()
	previousDB := DB
	previousRedisEnabled := common.RedisEnabled
	previousSettings := *operation_setting.GetTokenSetting()
	previousGroupCol := commonGroupCol
	previousKeyCol := commonKeyCol
	t.Cleanup(func() {
		DB = previousDB
		common.RedisEnabled = previousRedisEnabled
		*operation_setting.GetTokenSetting() = previousSettings
		commonGroupCol = previousGroupCol
		commonKeyCol = previousKeyCol
	})

	DB = db
	if db.Dialector.Name() == "postgres" {
		commonGroupCol = `"group"`
		commonKeyCol = `"key"`
	} else {
		commonGroupCol = "`group`"
		commonKeyCol = "`key`"
	}
	common.RedisEnabled = false
	var databaseVersion string
	versionQuery := "SELECT VERSION()"
	if db.Dialector.Name() == "sqlite" {
		versionQuery = "SELECT sqlite_version()"
	}
	require.NoError(t, DB.Raw(versionQuery).Scan(&databaseVersion).Error)
	t.Logf("database=%s version=%s", db.Dialector.Name(), databaseVersion)
	require.NoError(t, DB.AutoMigrate(&User{}, &tokenLifecycleLegacyToken{}))
	require.NoError(t, DB.Create(&tokenLifecycleLegacyToken{
		UserId: 99, Key: "legacy-preserved", CreatedTime: 100,
	}).Error)
	for range 2 {
		require.NoError(t, DB.AutoMigrate(&Token{}))
	}
	assert.True(t, DB.Migrator().HasColumn(&Token{}, "CreatedIp"))
	assert.True(t, DB.Migrator().HasIndex(&Token{}, "CreatedIp"))
	var preserved Token
	require.NoError(t, DB.Where(commonKeyCol+" = ?", "legacy-preserved").First(&preserved).Error)
	assert.EqualValues(t, 100, preserved.CreatedTime)

	users := []User{
		{Username: "risk-one", Password: "test", Status: 1, Role: 1, Group: "default", AffCode: "risk-one"},
		{Username: "risk-two", Password: "test", Status: 1, Role: 1, Group: "default", AffCode: "risk-two"},
	}
	require.NoError(t, DB.Create(&users).Error)
	tokens := []Token{
		{UserId: users[0].Id, Key: "old-one", Status: 1, CreatedTime: 90, CreatedIp: "203.0.113.10", UnlimitedQuota: true, ExpiredTime: -1},
		{UserId: users[0].Id, Key: "old-two", Status: 1, CreatedTime: 99, CreatedIp: "198.51.100.1", UnlimitedQuota: true, ExpiredTime: -1},
		{UserId: users[0].Id, Key: "boundary", Status: 1, CreatedTime: 100, CreatedIp: "203.0.113.10", UnlimitedQuota: true, ExpiredTime: -1},
		{UserId: users[1].Id, Key: "soft-deleted", Status: 1, CreatedTime: 110, CreatedIp: "203.0.113.10", UnlimitedQuota: true, ExpiredTime: -1},
		{UserId: users[0].Id, Key: "same-user-only", Status: 1, CreatedTime: 120, CreatedIp: "198.51.100.1", UnlimitedQuota: true, ExpiredTime: -1},
	}
	require.NoError(t, DB.Create(&tokens).Error)
	require.NoError(t, tokens[3].Delete())

	riskRows, err := FindSuspiciousTokenCreationUsers(80, 130, "", "", "")
	require.NoError(t, err)
	require.Len(t, riskRows, 2)
	for _, row := range riskRows {
		require.Len(t, row.RelatedIPs, 1)
		assert.Equal(t, "203.0.113.10", row.RelatedIPs[0].IP)
		assert.EqualValues(t, 2, row.RelatedIPs[0].DistinctUserCount)
		assert.Equal(t, "low", row.Severity)
	}

	stats, err := ExpireTokensCreatedBefore(context.Background(), 100)
	require.NoError(t, err)
	assert.EqualValues(t, 2, stats.Deleted)
	assert.EqualValues(t, 2, stats.Scanned)
	stats, err = ExpireTokensCreatedBefore(context.Background(), 100)
	require.NoError(t, err)
	assert.Zero(t, stats.Deleted)
	assert.Zero(t, stats.Scanned)
	var boundaryToken Token
	require.NoError(t, DB.Where(commonKeyCol+" = ?", "boundary").First(&boundaryToken).Error)
	operation_setting.GetTokenSetting().PeriodicExpirationEnabled = true
	operation_setting.GetTokenSetting().PeriodicExpirationTime = "12:00"
	_, err = ValidateUserToken("boundary")
	assert.ErrorIs(t, err, ErrTokenInvalid)

	serialized, err := common.Marshal(tokens[0])
	require.NoError(t, err)
	assert.NotContains(t, string(serialized), "created_ip")
	assert.NotContains(t, string(serialized), "203.0.113.10")
}

func TestTokenPeriodicExpirationRejectsCachedSnapshotAndInvalidatesCache(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	previousDB := DB
	previousRedisEnabled := common.RedisEnabled
	previousRDB := common.RDB
	previousSettings := *operation_setting.GetTokenSetting()
	previousKeyCol := commonKeyCol
	t.Cleanup(func() {
		DB = previousDB
		common.RedisEnabled = previousRedisEnabled
		common.RDB = previousRDB
		*operation_setting.GetTokenSetting() = previousSettings
		commonKeyCol = previousKeyCol
	})

	DB = db
	commonKeyCol = "`key`"
	require.NoError(t, DB.AutoMigrate(&Token{}))
	server := miniredis.RunT(t)
	common.RedisEnabled = true
	common.RDB = redis.NewClient(&redis.Options{Addr: server.Addr()})

	settings := operation_setting.GetTokenSetting()
	settings.PeriodicExpirationEnabled = true
	settings.PeriodicExpirationTime = "12:00"
	boundary, _, err := operation_setting.TokenExpirationBoundary(time.Now())
	require.NoError(t, err)
	token := Token{
		UserId: 1, Key: "cached-old-key", Status: common.TokenStatusEnabled,
		CreatedTime: boundary.Unix() - 1, UnlimitedQuota: true, ExpiredTime: -1,
	}
	require.NoError(t, DB.Create(&token).Error)
	_, err = cacheInitToken(token)
	require.NoError(t, err)
	require.True(t, server.Exists(getTokenCacheKey(token.Key)))

	_, err = ValidateUserToken(token.Key)
	assert.ErrorIs(t, err, ErrTokenInvalid)
	stats, err := ExpireTokensCreatedBefore(t.Context(), boundary.Unix())
	require.NoError(t, err)
	assert.EqualValues(t, 1, stats.Deleted)
	assert.Zero(t, stats.CacheFailureCount)
	assert.False(t, server.Exists(getTokenCacheKey(token.Key)))
	assert.True(t, server.Exists(getTokenCacheFenceKey(token.Key)))
}

func TestTokenPeriodicExpirationAndRiskEvidence(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	runTokenPeriodicExpirationAndRiskEvidence(t, db)
}

func TestTokenPeriodicExpirationAndRiskEvidenceMySQL(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("TEST_MYSQL_DSN"))
	if dsn == "" {
		t.Skip("TEST_MYSQL_DSN is not configured")
	}
	db, err := gorm.Open(mysql.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	runTokenPeriodicExpirationAndRiskEvidence(t, db)
}

func TestTokenPeriodicExpirationAndRiskEvidencePostgreSQL(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("TEST_POSTGRES_DSN"))
	if dsn == "" {
		t.Skip("TEST_POSTGRES_DSN is not configured")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	runTokenPeriodicExpirationAndRiskEvidence(t, db)
}

func TestTokenExpirationBoundary(t *testing.T) {
	settings := operation_setting.GetTokenSetting()
	previousSettings := *settings
	t.Cleanup(func() { *settings = previousSettings })

	settings.PeriodicExpirationTime = "12:00"
	boundary, date, err := operation_setting.TokenExpirationBoundary(time.Date(2026, 9, 16, 3, 59, 0, 0, time.UTC))
	require.NoError(t, err)
	assert.Equal(t, "2026-09-15", date)
	assert.Equal(t, time.Date(2026, 9, 15, 4, 0, 0, 0, time.UTC), boundary.UTC())

	boundary, date, err = operation_setting.TokenExpirationBoundary(time.Date(2026, 9, 16, 4, 0, 0, 0, time.UTC))
	require.NoError(t, err)
	assert.Equal(t, "2026-09-16", date)
	assert.Equal(t, time.Date(2026, 9, 16, 4, 0, 0, 0, time.UTC), boundary.UTC())

	for _, invalid := range []string{"2:00", "24:00", "12:60", "12:00:00", "noon"} {
		assert.Error(t, operation_setting.ValidatePeriodicExpirationTime(invalid), invalid)
	}
	assert.NoError(t, operation_setting.ValidatePeriodicExpirationTime("00:00"))
	assert.NoError(t, operation_setting.ValidatePeriodicExpirationTime("23:59"))
}
