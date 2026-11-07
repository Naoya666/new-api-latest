package model

import (
	"context"
	"errors"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/glebarez/sqlite"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/clickhouse"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// Token schema from v1.0.0-rc.37, before creation-network telemetry.
type tokenLifecycleLegacyToken struct {
	Id                 int            `json:"id"`
	UserId             int            `json:"user_id" gorm:"index"`
	Key                string         `json:"key" gorm:"type:varchar(128);uniqueIndex"`
	Status             int            `json:"status" gorm:"default:1"`
	Name               string         `json:"name" gorm:"index" `
	CreatedTime        int64          `json:"created_time" gorm:"bigint"`
	AccessedTime       int64          `json:"accessed_time" gorm:"bigint"`
	ExpiredTime        int64          `json:"expired_time" gorm:"bigint;default:-1"` // -1 means never expired
	RemainQuota        int            `json:"remain_quota" gorm:"default:0"`
	UnlimitedQuota     bool           `json:"unlimited_quota"`
	ModelLimitsEnabled bool           `json:"model_limits_enabled"`
	ModelLimits        string         `json:"model_limits" gorm:"type:text"`
	AllowIps           *string        `json:"allow_ips" gorm:"default:''"`
	UsedQuota          int            `json:"used_quota" gorm:"default:0"` // used quota
	Group              string         `json:"group" gorm:"default:''"`
	CrossGroupRetry    bool           `json:"cross_group_retry"` // 跨分组重试，仅auto分组有效
	AutoGroups         string         `json:"-" gorm:"type:text"`
	DeletedAt          gorm.DeletedAt `gorm:"index"`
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
	assert.True(t, DB.Migrator().HasColumn(&Token{}, "StunIPs"))
	require.Error(t, DB.Create(&Token{Key: "legacy-preserved"}).Error, "migration must preserve unique token keys")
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

func TestSuspiciousActivityDeduplicationAndWindow(t *testing.T) {
	logs := []Log{
		{UserId: 1, CreatedAt: 100, Type: LogTypeError, RequestId: "retry", Ip: "203.0.113.1", Other: `{"status_code":429}`},
		{UserId: 1, CreatedAt: 101, Type: LogTypeConsume, RequestId: "retry", Ip: "203.0.113.1", UseTime: 4, TokenId: 7, TokenName: "key"},
		{UserId: 1, CreatedAt: 102, Type: LogTypeError, RequestId: "rpm", Ip: "203.0.113.2", Other: `{"admin_info":{"risk_event":"newapi_rpm_limit"},"status_code":429}`},
		{UserId: 1, CreatedAt: 160, Type: LogTypeConsume, RequestId: "third", Ip: "203.0.113.3", UseTime: 2},
		{UserId: 1, CreatedAt: 161, Type: LogTypeConsume, RequestId: "boundary", Ip: "203.0.113.4", UseTime: 3},
		{UserId: 1, CreatedAt: 162, Type: LogTypeError, Ip: "", Other: `{"status_code":429}`},
		{UserId: 2, CreatedAt: 101, Type: LogTypeConsume, RequestId: "retry", Ip: "203.0.113.1"},
		{UserId: 3, CreatedAt: 103, Type: LogTypeConsume, RequestId: "other", Ip: "203.0.113.1"},
	}
	rows := AggregateSuspiciousActivity(logs)
	row := rows[1]
	require.NotNil(t, row)
	assert.Equal(t, 5, row.RequestCount, "retry records represent one client request")
	assert.Equal(t, 4, row.IPCount)
	assert.Equal(t, 4, row.IPRequestCount)
	assert.Equal(t, 1, row.SharedIPCount)
	assert.Equal(t, 3, row.PeakIPs, "the left edge of the 60-second window is excluded")
	assert.Equal(t, 3, row.PeakRequests)
	assert.Equal(t, 1, row.RPMRejects, "upstream 429 and unmarked errors are not gateway RPM rejections")
	assert.Equal(t, 3.0, row.AverageSeconds)
	assert.EqualValues(t, 101, row.FirstRequestAt)
	assert.EqualValues(t, 162, row.LastRequestAt)
	require.Len(t, row.RequestTokens, 1)
	assert.Equal(t, RequestTokenEvidence{ID: 7, Name: "key", Requests: 1}, row.RequestTokens[0])
	ScoreSuspiciousActivity(row)
	assert.Equal(t, 70, row.Score)
	assert.Equal(t, "high", row.Severity)
	reversed := slices.Clone(logs)
	slices.Reverse(reversed)
	reordered := AggregateSuspiciousActivity(reversed)[1]
	ScoreSuspiciousActivity(reordered)
	assert.Equal(t, row, reordered, "database row order must not change retry deduplication or peak counts")

	normal := AggregateSuspiciousActivity([]Log{{UserId: 4, CreatedAt: 100, Type: LogTypeConsume}})[4]
	ScoreSuspiciousActivity(normal)
	assert.Zero(t, normal.Score)
	assert.Zero(t, normal.IPCount)
	assert.Zero(t, normal.RPMRejects)
	for _, tc := range []struct {
		score int
		row   SuspiciousUserActivity
	}{
		{10, SuspiciousUserActivity{SuspiciousTokenCreationUser: SuspiciousTokenCreationUser{RelatedIPs: []SuspiciousTokenCreationEvidence{{DistinctUserCount: 2}}}}},
		{20, SuspiciousUserActivity{IPCount: 10}},
		{25, SuspiciousUserActivity{RPMRejects: 1}},
		{100, SuspiciousUserActivity{IPCount: 40, PeakIPs: 8, SharedIPCount: 4, PeakRequests: 200, RPMRejects: 20, SuspiciousTokenCreationUser: SuspiciousTokenCreationUser{RelatedIPs: []SuspiciousTokenCreationEvidence{{DistinctUserCount: 10}}}}},
	} {
		ScoreSuspiciousActivity(&tc.row)
		assert.Equal(t, tc.score, tc.row.Score)
	}
}

func TestSuspiciousActivityDatabases(t *testing.T) {
	cases := []struct {
		name, dsn string
		dialector func(string) gorm.Dialector
	}{
		{"sqlite", ":memory:", sqlite.Open},
		{"mysql", os.Getenv("TEST_MYSQL_DSN"), mysql.Open},
		{"postgres", os.Getenv("TEST_POSTGRES_DSN"), postgres.Open},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if tc.dsn == "" {
				t.Skip("database DSN not configured")
			}
			db, err := gorm.Open(tc.dialector(tc.dsn), &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(1)
			t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
			oldDB, oldLogDB, oldGroup, oldKey := DB, LOG_DB, commonGroupCol, commonKeyCol
			DB, LOG_DB = db, db
			commonGroupCol, commonKeyCol = "`group`", "`key`"
			if tc.name == "postgres" {
				commonGroupCol, commonKeyCol = `"group"`, `"key"`
			}
			t.Cleanup(func() { DB, LOG_DB, commonGroupCol, commonKeyCol = oldDB, oldLogDB, oldGroup, oldKey })
			// Tests use disposable databases supplied through the TEST_* DSNs.
			require.NoError(t, db.Migrator().DropTable(&Token{}, &User{}, &Log{}))
			for range 2 {
				require.NoError(t, db.AutoMigrate(&User{}, &Token{}, &Log{}))
			}
			var version string
			query := "SELECT VERSION()"
			if tc.name == "sqlite" {
				query = "SELECT sqlite_version()"
			}
			require.NoError(t, db.Raw(query).Scan(&version).Error)
			t.Logf("database=%s version=%s", tc.name, version)
			users := []User{{Username: "activity-only", AffCode: "activity-only", Group: "default"}, {Username: "creation-one", AffCode: "creation-one", Group: "default"}, {Username: "creation-two", AffCode: "creation-two", Group: "default"}, {Username: "ordinary", AffCode: "ordinary", Group: "default"}}
			require.NoError(t, db.Create(&users).Error)
			require.NoError(t, db.Create(&[]Token{{UserId: users[1].Id, Key: "risk-key-one", CreatedIp: "203.0.113.1", CreatedTime: 100}, {UserId: users[2].Id, Key: "risk-key-two", CreatedIp: "203.0.113.1", CreatedTime: 110}}).Error)
			logs := []Log{
				{UserId: users[0].Id, Type: LogTypeConsume, CreatedAt: 110, Ip: "198.51.100.1", RequestId: "one", TokenId: 10, TokenName: "token", UseTime: 3},
				{UserId: users[0].Id, Type: LogTypeConsume, CreatedAt: 111, Ip: "198.51.100.2", RequestId: "two"},
				{UserId: users[0].Id, Type: LogTypeError, CreatedAt: 112, Ip: "198.51.100.3", RequestId: "three", Other: `{"admin_info":{"risk_event":"newapi_rpm_limit"}}`},
				{UserId: users[3].Id, Type: LogTypeConsume, CreatedAt: 112, Ip: "198.51.100.10", RequestId: "ordinary"},
				{UserId: users[3].Id, Type: LogTypeError, CreatedAt: 130, Ip: "198.51.100.11", RequestId: "outside", Other: `{"admin_info":{"risk_event":"newapi_rpm_limit"}}`},
				{UserId: users[1].Id, Type: LogTypeConsume, CreatedAt: 86400, Ip: "198.51.100.1", RequestId: "next-day"},
				{UserId: users[2].Id, Type: LogTypeConsume, CreatedAt: 172800, Ip: "198.51.100.1", RequestId: "third-day"},
			}
			require.NoError(t, db.Create(&logs).Error)
			var logQueries atomic.Int64
			require.NoError(t, db.Callback().Query().Before("gorm:query").Register("risk_cache_queries", func(tx *gorm.DB) {
				if tx.Statement.Table == "logs" {
					logQueries.Add(1)
				}
			}))

			rows, partial, err := FindSuspiciousUsers(t.Context(), 100, 130, "", "", "")
			require.NoError(t, err)
			assert.False(t, partial)
			require.Len(t, rows, 3)
			assert.Equal(t, "activity-only", rows[0].Username)
			assert.Equal(t, 50, rows[0].Score)
			assert.Equal(t, 3, rows[0].RequestCount)
			assert.Equal(t, "medium", rows[0].Severity)
			assert.Equal(t, 1, rows[0].RequestTokenCount)
			filtered, _, err := FindSuspiciousUsers(t.Context(), 100, 130, "activity-only", "198.51.100.2", "medium")
			require.NoError(t, err)
			require.Len(t, filtered, 1)
			assert.Equal(t, 3, filtered[0].RequestCount, "IP filters select users without changing their evidence window")
			filtered, _, err = FindSuspiciousUsers(t.Context(), 100, 130, "activity-only", "", "high")
			require.NoError(t, err)
			assert.Empty(t, filtered)

			assert.EqualValues(t, 1, logQueries.Load(), "changing user/IP/severity filters must reuse the same window snapshot")
			paged, err := FindSuspiciousUsersPage(t.Context(), SuspiciousUsersQuery{Start: 100, End: 130, Page: 2, PageSize: 1})
			require.NoError(t, err)
			require.Len(t, paged.Items, 1)
			assert.Equal(t, 3, paged.Total)
			assert.EqualValues(t, 1, logQueries.Load(), "pagination must not reread request logs")

			expanded, _, err := FindSuspiciousUsers(t.Context(), 100, 172801, "activity-only", "", "")
			require.NoError(t, err)
			require.Len(t, expanded, 1)
			assert.Equal(t, 1, expanded[0].SharedIPCount, "shared accounts across days must be evaluated in the selected window")
			assert.Equal(t, 70, expanded[0].Score)
			boundary, _, err := FindSuspiciousUsers(t.Context(), 100, 172800, "activity-only", "", "")
			require.NoError(t, err)
			require.Len(t, boundary, 1)
			assert.Zero(t, boundary[0].SharedIPCount, "the exclusive upper bound must not include a third account")
			filtered, _, err = FindSuspiciousUsers(t.Context(), 200, 300, "", "", "")
			require.NoError(t, err)
			assert.Empty(t, filtered)

			stunTokens := []Token{
				{UserId: users[1].Id, Key: "stun-one", CreatedTime: 400, CreatedIp: "8.8.8.8", StunIPs: "8.8.8.8,2001:4860::1234"},
				{UserId: users[2].Id, Key: "stun-two", CreatedTime: 410, CreatedIp: "8.8.8.8", StunIPs: "8.8.8.8,2001:4860::1234"},
				{UserId: users[1].Id, Key: "stun-repeat", CreatedTime: 420, StunIPs: "2001:4860::1234"},
				{UserId: users[3].Id, Key: "stun-outside", CreatedTime: 430, StunIPs: "2001:4860::1234"},
			}
			require.NoError(t, db.Create(&stunTokens).Error)
			require.NoError(t, db.Delete(&stunTokens[1]).Error)
			stunRows, _, err := FindSuspiciousUsers(t.Context(), 400, 430, "", "2001:4860::1234", "")
			require.NoError(t, err)
			require.Len(t, stunRows, 2, "soft-deleted keys retain evidence; the end boundary stays exclusive")
			for _, row := range stunRows {
				assert.Equal(t, 30, row.Score, "IPv4 is counted once across creation and STUN; shared IPv6 adds 20")
				require.Len(t, row.RelatedIPs, 1)
				require.Len(t, row.StunIPs, 2)
				assert.EqualValues(t, 2, row.StunIPs[0].DistinctUserCount)
				serialized, err := common.Marshal(stunTokens[0])
				require.NoError(t, err)
				assert.NotContains(t, string(serialized), "stun_ips")
				assert.NotContains(t, string(serialized), "2001:4860")
			}
			assert.EqualValues(t, 2, stunRows[0].StunIPs[0].UserTokenCount)
			stunRows[0].StunIPs[0].IP = "masked"
			again, _, err := FindSuspiciousUsers(t.Context(), 400, 430, "", "2001:4860::1234", "")
			require.NoError(t, err)
			assert.Equal(t, "2001:4860::1234", again[0].StunIPs[0].IP, "masking must not mutate cached evidence")

			// More than the former global limit must not hide older activity,
			// whether or not the administrator filters by username.
			laterLogs := make([]Log, 100001)
			for i := range laterLogs {
				laterLogs[i] = Log{UserId: users[3].Id, Type: LogTypeConsume, CreatedAt: 120}
			}
			require.NoError(t, db.CreateInBatches(&laterLogs, 500).Error)
			for _, username := range []string{"", "activity-only"} {
				complete, partial, err := FindSuspiciousUsers(t.Context(), 100, 129, username, "", "")
				require.NoError(t, err)
				assert.False(t, partial)
				index := slices.IndexFunc(complete, func(row SuspiciousUserActivity) bool { return row.UserID == users[0].Id })
				require.NotEqual(t, -1, index, "older user activity must remain visible")
				assert.Equal(t, 3, complete[index].RequestCount)
				assert.EqualValues(t, 110, complete[index].FirstRequestAt)
				assert.EqualValues(t, 112, complete[index].LastRequestAt)
				if username == "" {
					index = slices.IndexFunc(complete, func(row SuspiciousUserActivity) bool { return row.UserID == users[3].Id })
					require.NotEqual(t, -1, index)
					assert.Equal(t, 100002, complete[index].RequestCount)
				} else {
					assert.Len(t, complete, 1)
				}
			}
		})
	}
}

func TestSuspiciousActivitySeparateClickHouseLogDatabase(t *testing.T) {
	dsn := os.Getenv("TEST_CLICKHOUSE_DSN")
	if dsn == "" {
		t.Skip("TEST_CLICKHOUSE_DSN is not configured")
	}
	mainDB, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	logDB, err := gorm.Open(clickhouse.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	previousDB, previousLogDB, previousGroup, previousKey := DB, LOG_DB, commonGroupCol, commonKeyCol
	DB, LOG_DB = mainDB, logDB
	commonGroupCol, commonKeyCol = "`group`", "`key`"
	t.Cleanup(func() {
		DB, LOG_DB, commonGroupCol, commonKeyCol = previousDB, previousLogDB, previousGroup, previousKey
	})
	mainSQL, err := mainDB.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, mainSQL.Close()) })
	logSQL, err := logDB.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, logSQL.Close()) })
	require.NoError(t, mainDB.AutoMigrate(&User{}, &Token{}))
	require.NoError(t, logDB.Exec("DROP TABLE IF EXISTS logs").Error)
	require.NoError(t, logDB.Exec(clickHouseLogCreateTableSQL(0)).Error)
	var version string
	require.NoError(t, logDB.Raw("SELECT version()").Scan(&version).Error)
	t.Logf("ClickHouse version=%s", version)
	user := User{Username: "clickhouse-risk", AffCode: "clickhouse-risk", Group: "default"}
	require.NoError(t, mainDB.Create(&user).Error)
	require.NoError(t, logDB.Create(&Log{UserId: user.Id, CreatedAt: 110, Type: LogTypeError, Ip: "198.51.100.1", RequestId: "ch-rpm", Other: `{"admin_info":{"risk_event":"newapi_rpm_limit"}}`}).Error)
	rows, partial, err := FindSuspiciousUsers(t.Context(), 100, 120, "", "", "")
	require.NoError(t, err)
	assert.False(t, partial)
	require.Len(t, rows, 1)
	assert.Equal(t, "clickhouse-risk", rows[0].Username)
	assert.Equal(t, 1, rows[0].RPMRejects)
	assert.Equal(t, 25, rows[0].Score)
}

func TestSuspiciousUserAnalysisCacheExpiryEvictionAndRetry(t *testing.T) {
	cache := newSuspiciousUserAnalysisCache()
	var clock atomic.Int64
	clock.Store(time.Date(2026, 11, 5, 0, 0, 0, 0, time.UTC).UnixNano())
	cache.now = func() time.Time { return time.Unix(0, clock.Load()) }
	counts := make(map[int64]int)
	for _, window := range []int64{1, 2, 3, 4, 1, 5, 2} {
		_, err := cache.get(t.Context(), suspiciousUserAnalysisKey{Start: window}, func(context.Context) (*suspiciousUserAnalysis, error) {
			counts[window]++
			return &suspiciousUserAnalysis{}, nil
		})
		require.NoError(t, err)
		clock.Add(int64(time.Second))
	}
	assert.Equal(t, 1, counts[1], "recently used windows should survive eviction")
	assert.Equal(t, 2, counts[2], "the least recently used window should be recomputed")
	clock.Add(int64(time.Minute))
	_, err := cache.get(t.Context(), suspiciousUserAnalysisKey{Start: 1}, func(context.Context) (*suspiciousUserAnalysis, error) {
		counts[1]++
		return &suspiciousUserAnalysis{}, nil
	})
	require.NoError(t, err)
	assert.Equal(t, 2, counts[1], "expired windows must be refreshed")
	attempts := 0
	for range 2 {
		_, err = cache.get(t.Context(), suspiciousUserAnalysisKey{Start: 9}, func(context.Context) (*suspiciousUserAnalysis, error) {
			attempts++
			return nil, errors.New("database unavailable")
		})
		require.EqualError(t, err, "database unavailable")
	}
	assert.Equal(t, 2, attempts, "failed calculations must not be cached")
}

func TestSuspiciousUserAnalysisCacheSharesCalculationAfterCallerCancellation(t *testing.T) {
	cache := newSuspiciousUserAnalysisCache()
	started, release := make(chan struct{}), make(chan struct{})
	firstContext, cancel := context.WithCancel(t.Context())
	defer cancel()
	firstResult := make(chan error, 1)
	var loads atomic.Int64
	loader := func(ctx context.Context) (*suspiciousUserAnalysis, error) {
		loads.Add(1)
		close(started)
		<-release
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		return &suspiciousUserAnalysis{Partial: true}, nil
	}
	key := suspiciousUserAnalysisKey{Start: 100, End: 200}
	go func() { _, err := cache.get(firstContext, key, loader); firstResult <- err }()
	<-started
	cancel()
	require.ErrorIs(t, <-firstResult, context.Canceled)
	secondResult := make(chan *suspiciousUserAnalysis, 1)
	secondError := make(chan error, 1)
	go func() { result, err := cache.get(t.Context(), key, loader); secondResult <- result; secondError <- err }()
	close(release)
	require.NoError(t, <-secondError)
	analysis := <-secondResult
	require.NotNil(t, analysis)
	assert.True(t, analysis.Partial)
	assert.EqualValues(t, 1, loads.Load(), "identical windows share the in-flight calculation or its completed cache entry")
}

func TestSuspiciousUserPagesDoNotMutateCachedEvidence(t *testing.T) {
	cache := newSuspiciousUserAnalysisCache()
	previous := riskAnalysisCache
	riskAnalysisCache = cache
	t.Cleanup(func() { riskAnalysisCache = previous })
	row := SuspiciousUserActivity{
		SuspiciousTokenCreationUser: SuspiciousTokenCreationUser{UserID: 1, Username: "cached-user", Severity: "high", RelatedIPs: []SuspiciousTokenCreationEvidence{{IP: "198.51.100.1"}}},
		Score:                       75, Dimensions: []RiskDimension{{Key: "peak_ips", Value: 3, Points: 25}},
		SharedIPs: []RequestIPEvidence{{IP: "203.0.113.1", Users: 3}}, RequestTokens: []RequestTokenEvidence{{ID: 7, Name: "token", Requests: 2}},
	}
	for i := range 25 {
		row.RequestIPs = append(row.RequestIPs, RequestIPEvidence{IP: "203.0.113." + strconv.Itoa(i), Requests: 25 - i})
	}
	snapshot := &suspiciousUserAnalysis{Rows: []SuspiciousUserActivity{row, {SuspiciousTokenCreationUser: SuspiciousTokenCreationUser{UserID: 2, Username: "other", Severity: "low"}, Score: 10}}}
	_, err := cache.get(t.Context(), suspiciousUserAnalysisKey{Start: 100, End: 200, MainDB: DB, LogDB: LOG_DB}, func(context.Context) (*suspiciousUserAnalysis, error) { return snapshot, nil })
	require.NoError(t, err)
	query := SuspiciousUsersQuery{Start: 100, End: 200, Page: 1, PageSize: 1}
	page, err := FindSuspiciousUsersPage(t.Context(), query)
	require.NoError(t, err)
	assert.Equal(t, 2, page.Total)
	require.Len(t, page.Items, 1)
	require.Len(t, page.Items[0].RequestIPs, 20)
	page.Items[0].RequestIPs[0].IP = "masked"
	page.Items[0].SharedIPs[0].IP = "masked"
	page.Items[0].RelatedIPs[0].IP = "masked"
	page.Items[0].Dimensions[0].Points = 0
	page.Items[0].RequestTokens[0].Name = "changed"
	query.IP = "203.0.113.24"
	fresh, err := FindSuspiciousUsersPage(t.Context(), query)
	require.NoError(t, err)
	require.Len(t, fresh.Items, 1)
	assert.Equal(t, 1, fresh.Total)
	assert.Equal(t, "203.0.113.0", fresh.Items[0].RequestIPs[0].IP)
	assert.Equal(t, "203.0.113.1", fresh.Items[0].SharedIPs[0].IP)
	assert.Equal(t, "198.51.100.1", fresh.Items[0].RelatedIPs[0].IP)
	assert.Equal(t, 25, fresh.Items[0].Dimensions[0].Points)
	assert.Equal(t, "token", fresh.Items[0].RequestTokens[0].Name)
	query.IP = ""
	query.Page = 2
	second, err := FindSuspiciousUsersPage(t.Context(), query)
	require.NoError(t, err)
	require.Len(t, second.Items, 1)
	assert.Equal(t, 2, second.Items[0].UserID)
	query.Page = int(^uint(0) >> 1)
	empty, err := FindSuspiciousUsersPage(t.Context(), query)
	require.NoError(t, err)
	assert.Empty(t, empty.Items)
	assert.Equal(t, 2, empty.Total)
}

func TestNormalizeStunIPs(t *testing.T) {
	for _, tc := range []struct {
		name  string
		value any
		want  string
	}{
		{"omitted", nil, ""},
		{"wrong shape", "8.8.8.8", ""},
		{"invalid and local", []any{nil, 123, "bad", "127.0.0.1", "10.0.0.1", "::1", "fc00::1", "fe80::1", "224.0.0.1"}, ""},
		{"canonical dual stack", []any{" 8.8.8.8 ", "::ffff:8.8.8.8", "2001:4860:0000::1234", "2001:4860::1234"}, "8.8.8.8,2001:4860::1234"},
		{"eight address bound", []any{"8.8.8.1", "8.8.8.2", "8.8.8.3", "8.8.8.4", "8.8.8.5", "8.8.8.6", "8.8.8.7", "8.8.8.8", "8.8.8.9"}, "8.8.8.1,8.8.8.2,8.8.8.3,8.8.8.4,8.8.8.5,8.8.8.6,8.8.8.7,8.8.8.8"},
	} {
		t.Run(tc.name, func(t *testing.T) { assert.Equal(t, tc.want, NormalizeStunIPs(tc.value)) })
	}
}

func TestStunServerConfiguration(t *testing.T) {
	for _, value := range []string{"turn:example.com:3478", "stun:user@example.com:3478", "stun:example.com/path", "stun:example.com:0", "stun:example.com:65536", "stun:", "stun:example.com:", "stun:[not-ip]:3478", "stun:2001:4860::1", strings.Repeat("stun:example.com\n", 9)} {
		_, err := operation_setting.NormalizeStunServers(value)
		assert.Error(t, err, value)
	}
	got, err := operation_setting.NormalizeStunServers(" stun:example.com:3478 \n stun:[2001:4860::1]:3478 ")
	require.NoError(t, err)
	assert.Equal(t, "stun:example.com:3478\nstun:[2001:4860::1]:3478", got)
}

func TestStunRiskWeights(t *testing.T) {
	for _, tc := range []struct {
		family string
		users  int64
		points int
	}{
		{"ipv4", 1, 0}, {"ipv6", 1, 0}, {"ipv4", 2, 10}, {"ipv6", 2, 20},
	} {
		row := &SuspiciousUserActivity{StunIPs: []StunIPEvidence{{Family: tc.family, SuspiciousTokenCreationEvidence: SuspiciousTokenCreationEvidence{IP: "address", DistinctUserCount: tc.users}}}}
		ScoreSuspiciousActivity(row)
		assert.Equal(t, tc.points, row.Score)
	}
}
