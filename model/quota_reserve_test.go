package model

import (
	"errors"
	"math"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func createReserveTestUser(t *testing.T, quota int) User {
	t.Helper()
	user := User{
		Username:    "reserve-user-" + common.GetRandomString(6),
		Password:    "unused-password-hash",
		Role:        common.RoleCommonUser,
		Status:      common.UserStatusEnabled,
		Group:       "default",
		AuthVersion: 1,
		Quota:       quota,
		AffCode:     "reserve-aff-" + common.GetRandomString(8),
	}
	require.NoError(t, DB.Create(&user).Error)
	return user
}

func createReserveTestToken(t *testing.T, remainQuota int) Token {
	t.Helper()
	token := Token{
		UserId:      1,
		Key:         "reserve-token-" + common.GetRandomString(8),
		Name:        "reserve-test",
		Status:      common.TokenStatusEnabled,
		ExpiredTime: -1,
		RemainQuota: remainQuota,
	}
	require.NoError(t, token.Insert())
	return token
}

func getUserQuotaFromDB(t *testing.T, id int) int {
	t.Helper()
	var user User
	require.NoError(t, DB.Select("quota").First(&user, id).Error)
	return user.Quota
}

func getTokenFromDB(t *testing.T, id int) Token {
	t.Helper()
	var token Token
	require.NoError(t, DB.First(&token, id).Error)
	return token
}

func resetBatchUpdateTestState(t *testing.T) {
	t.Helper()
	oldBatchEnabled := common.BatchUpdateEnabled
	common.BatchUpdateEnabled = false
	for i := range BatchUpdateTypeCount {
		batchUpdateLocks[i].Lock()
		batchUpdateStores[i] = make(map[int]int)
		batchUpdateLocks[i].Unlock()
	}
	t.Cleanup(func() {
		common.BatchUpdateEnabled = oldBatchEnabled
		for i := range BatchUpdateTypeCount {
			batchUpdateLocks[i].Lock()
			batchUpdateStores[i] = make(map[int]int)
			batchUpdateLocks[i].Unlock()
		}
	})
}

func TestTryReserveQuotaWithoutRedis(t *testing.T) {
	truncateTables(t)
	resetBatchUpdateTestState(t)

	user := createReserveTestUser(t, 100)
	reserved, err := TryReserveUserQuota(user.Id, 60)
	require.NoError(t, err)
	assert.True(t, reserved)
	assert.Equal(t, 40, getUserQuotaFromDB(t, user.Id))

	reserved, err = TryReserveUserQuota(user.Id, 41)
	require.NoError(t, err)
	assert.False(t, reserved)
	assert.Equal(t, 40, getUserQuotaFromDB(t, user.Id))

	token := createReserveTestToken(t, 80)
	reserved, err = TryReserveTokenQuota(token.Id, token.Key, 25, false)
	require.NoError(t, err)
	assert.True(t, reserved)
	reloaded := getTokenFromDB(t, token.Id)
	assert.Equal(t, 55, reloaded.RemainQuota)
	assert.Equal(t, 25, reloaded.UsedQuota)

	reserved, err = TryReserveTokenQuota(token.Id, token.Key, 56, false)
	require.NoError(t, err)
	assert.False(t, reserved)
	assert.Equal(t, 55, getTokenFromDB(t, token.Id).RemainQuota)
}

func TestRedisBatchReserveNeverFallsBackToStaleDatabaseBalance(t *testing.T) {
	truncateTables(t)
	resetBatchUpdateTestState(t)
	useUserCacheMiniRedis(t)
	common.BatchUpdateEnabled = true

	user := createReserveTestUser(t, 10)
	reserved, err := TryReserveUserQuota(user.Id, 8)
	require.NoError(t, err)
	assert.True(t, reserved)
	assert.Equal(t, 10, getUserQuotaFromDB(t, user.Id), "batch delta is not flushed yet")

	reserved, err = TryReserveUserQuota(user.Id, 3)
	require.NoError(t, err)
	assert.False(t, reserved, "stale DB balance must not authorize a second spend")
	cachedUser, err := GetUserCache(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 2, cachedUser.Quota)

	token := createReserveTestToken(t, 9)
	reserved, err = TryReserveTokenQuota(token.Id, token.Key, 7, false)
	require.NoError(t, err)
	assert.True(t, reserved)
	reserved, err = TryReserveTokenQuota(token.Id, token.Key, 3, false)
	require.NoError(t, err)
	assert.False(t, reserved)
	assert.Equal(t, 9, getTokenFromDB(t, token.Id).RemainQuota)

	batchUpdate()
	assert.Equal(t, 2, getUserQuotaFromDB(t, user.Id))
	reloadedToken := getTokenFromDB(t, token.Id)
	assert.Equal(t, 2, reloadedToken.RemainQuota)
	assert.Equal(t, 7, reloadedToken.UsedQuota)
}

func TestBatchUpdateAccumulatesTwoMaximumRequestCharges(t *testing.T) {
	truncateTables(t)
	resetBatchUpdateTestState(t)
	common.BatchUpdateEnabled = true

	user := createReserveTestUser(t, common.MaxQuota*2+100)
	require.NoError(t, DecreaseUserQuota(user.Id, common.MaxQuota, false))
	require.NoError(t, DecreaseUserQuota(user.Id, common.MaxQuota, false))

	batchUpdate()
	assert.Equal(t, 100, getUserQuotaFromDB(t, user.Id))
}

func TestBatchUpdateAccumulatorSaturatesOverflow(t *testing.T) {
	resetBatchUpdateTestState(t)

	addNewRecord(BatchUpdateTypeUserQuota, 1, math.MaxInt)
	addNewRecord(BatchUpdateTypeUserQuota, 1, 1)
	batchUpdateLocks[BatchUpdateTypeUserQuota].Lock()
	assert.Equal(t, math.MaxInt, batchUpdateStores[BatchUpdateTypeUserQuota][1])
	batchUpdateLocks[BatchUpdateTypeUserQuota].Unlock()

	batchUpdateLocks[BatchUpdateTypeUserQuota].Lock()
	batchUpdateStores[BatchUpdateTypeUserQuota] = make(map[int]int)
	batchUpdateLocks[BatchUpdateTypeUserQuota].Unlock()
	addNewRecord(BatchUpdateTypeUserQuota, 1, math.MinInt)
	addNewRecord(BatchUpdateTypeUserQuota, 1, -1)
	batchUpdateLocks[BatchUpdateTypeUserQuota].Lock()
	assert.Equal(t, math.MinInt, batchUpdateStores[BatchUpdateTypeUserQuota][1])
	batchUpdateLocks[BatchUpdateTypeUserQuota].Unlock()
}

func TestReserveFallsBackToDatabaseWhenRedisIsUnavailable(t *testing.T) {
	truncateTables(t)
	resetBatchUpdateTestState(t)
	server := useUserCacheMiniRedis(t)

	user := createReserveTestUser(t, 20)
	require.NoError(t, populateUserCache(user))
	server.Close()

	// Redis 故障时降级为数据库条件更新：服务保持可用且不会超扣。
	reserved, err := TryReserveUserQuota(user.Id, 5)
	require.NoError(t, err)
	assert.True(t, reserved)
	assert.Equal(t, 15, getUserQuotaFromDB(t, user.Id))

	reserved, err = TryReserveUserQuota(user.Id, 16)
	require.NoError(t, err)
	assert.False(t, reserved)
	assert.Equal(t, 15, getUserQuotaFromDB(t, user.Id))
}

func TestSynchronousReserveCompensatesCacheWhenPersistenceFails(t *testing.T) {
	truncateTables(t)
	resetBatchUpdateTestState(t)
	useUserCacheMiniRedis(t)

	user := createReserveTestUser(t, 10)
	require.NoError(t, populateUserCache(user))
	require.NoError(t, DB.Delete(&user).Error)

	reserved, err := TryReserveUserQuota(user.Id, 6)
	assert.False(t, reserved)
	assert.ErrorIs(t, err, gorm.ErrRecordNotFound)
	cached, cacheErr := cacheGetUserBase(user.Id)
	require.NoError(t, cacheErr)
	assert.Equal(t, 10, cached.Quota)

	token := createReserveTestToken(t, 12)
	_, err = GetTokenByKey(token.Key, true)
	require.NoError(t, err)
	require.NoError(t, DB.Delete(&token).Error)
	reserved, err = TryReserveTokenQuota(token.Id, token.Key, 7, false)
	assert.False(t, reserved)
	assert.ErrorIs(t, err, gorm.ErrRecordNotFound)
	cachedToken, cacheErr := cacheGetTokenByKey(token.Key)
	require.NoError(t, cacheErr)
	assert.Equal(t, 12, cachedToken.RemainQuota)
	assert.Zero(t, cachedToken.UsedQuota)
}

func TestTokenCacheInitPreservesLiveQuotaAndFenceBlocksStaleSnapshot(t *testing.T) {
	truncateTables(t)
	resetBatchUpdateTestState(t)
	server := useUserCacheMiniRedis(t)

	token := createReserveTestToken(t, 100)
	loaded, err := GetTokenByKey(token.Key, true)
	require.NoError(t, err)
	stale := *loaded

	result, err := cacheApplyTokenQuotaDelta(token.Id, token.Key, -70)
	require.NoError(t, err)
	require.Equal(t, cacheQuotaOK, result)

	// 已存在的哈希只刷新 TTL：数据库快照不得覆盖已被原子预扣的余额。
	code, err := cacheInitToken(stale)
	require.NoError(t, err)
	assert.Equal(t, 2, code)
	cached, err := cacheGetTokenByKey(token.Key)
	require.NoError(t, err)
	assert.Equal(t, 30, cached.RemainQuota)

	// 变更期间：fence 删除缓存并拦截并发读者手中的过期快照。
	require.NoError(t, invalidateTokenCacheForMutation(token.Key))
	code, err = cacheInitToken(stale)
	require.NoError(t, err)
	assert.Zero(t, code, "the pre-mutation snapshot must not be published while fenced")
	_, err = cacheGetTokenByKey(token.Key)
	assert.Error(t, err)

	// fence 过期后可重新从数据库水合。
	server.FastForward(time.Duration(tokenCacheFenceSeconds+1) * time.Second)
	fresh, err := GetTokenByKey(token.Key, false)
	require.NoError(t, err)
	assert.Equal(t, 100, fresh.RemainQuota)
	cached, err = cacheGetTokenByKey(token.Key)
	require.NoError(t, err)
	assert.Equal(t, 100, cached.RemainQuota)
}

func TestForfeitUserQuota(t *testing.T) {
	// The same regression cases run against real SQLite, MySQL and PostgreSQL.
	if driver := os.Getenv("KURO_TEST_DRIVER"); driver != "" {
		var dialector gorm.Dialector
		var dbType common.DatabaseType
		switch driver {
		case "mysql":
			dialector, dbType = mysql.Open(os.Getenv("KURO_TEST_DSN")), common.DatabaseTypeMySQL
		case "postgres":
			dialector, dbType = postgres.Open(os.Getenv("KURO_TEST_DSN")), common.DatabaseTypePostgreSQL
		default:
			t.Fatalf("unknown database driver %s", driver)
		}
		db, err := gorm.Open(dialector, &gorm.Config{})
		require.NoError(t, err)
		previousDB, previousType := DB, common.MainDatabaseType()
		DB = db
		common.SetMainDatabaseType(dbType)
		t.Cleanup(func() { DB = previousDB; common.SetMainDatabaseType(previousType) })
		require.NoError(t, DB.AutoMigrate(&User{}, &Checkin{}))
	}
	resetBatchUpdateTestState(t)
	var version string
	versionQuery := "SELECT version()"
	if common.MainDatabaseType() == common.DatabaseTypeSQLite {
		versionQuery = "SELECT sqlite_version()"
	}
	require.NoError(t, DB.Raw(versionQuery).Scan(&version).Error)
	t.Logf("database version: %s", version)
	user := createReserveTestUser(t, 100)
	other := createReserveTestUser(t, 80)
	for _, amount := range []int{-1, 0, 99, 101, common.MaxWalletQuota + 1} {
		ok, _ := ForfeitUserQuota(user.Id, amount)
		assert.False(t, ok)
		assert.Equal(t, 100, getUserQuotaFromDB(t, user.Id))
	}
	var group sync.WaitGroup
	results := make(chan bool, 2)
	for range 2 {
		group.Go(func() {
			ok, err := ForfeitUserQuota(user.Id, 100)
			assert.NoError(t, err)
			results <- ok
		})
	}
	group.Wait()
	close(results)
	successes := 0
	for ok := range results {
		if ok {
			successes++
		}
	}
	assert.Equal(t, 1, successes)
	assert.Zero(t, getUserQuotaFromDB(t, user.Id))
	assert.Equal(t, 80, getUserQuotaFromDB(t, other.Id))
	require.NoError(t, DB.First(&user, user.Id).Error)
	assert.Zero(t, user.UsedQuota)
	assert.Zero(t, user.RequestCount)
	var checkins int64
	require.NoError(t, DB.Model(&Checkin{}).Where("user_id = ?", user.Id).Count(&checkins).Error)
	assert.Zero(t, checkins)
	ok, err := ForfeitUserQuota(user.Id, 100)
	require.NoError(t, err)
	assert.False(t, ok, "replaying the same request must not charge again")
	// A newly credited balance must not be cleared by an old confirmation.
	require.NoError(t, IncreaseUserQuota(user.Id, 120, true))
	ok, err = ForfeitUserQuota(user.Id, 100)
	require.NoError(t, err)
	assert.False(t, ok)
	assert.Equal(t, 120, getUserQuotaFromDB(t, user.Id))
	maxUser := createReserveTestUser(t, common.MaxWalletQuota)
	ok, err = ForfeitUserQuota(maxUser.Id, common.MaxWalletQuota)
	require.NoError(t, err)
	require.True(t, ok)
	assert.Zero(t, getUserQuotaFromDB(t, maxUser.Id))
}

func TestForfeitUserQuotaPreservesPendingReservations(t *testing.T) {
	resetBatchUpdateTestState(t)
	server := useUserCacheMiniRedis(t)
	common.BatchUpdateEnabled = true
	user := createReserveTestUser(t, 100)
	ok, err := TryReserveUserQuota(user.Id, 30)
	require.NoError(t, err)
	require.True(t, ok)
	assert.Equal(t, 100, getUserQuotaFromDB(t, user.Id))
	ok, err = ForfeitUserQuota(user.Id, 100)
	require.NoError(t, err)
	assert.False(t, ok, "stale database balance cannot override pending reservations")
	ok, err = ForfeitUserQuota(user.Id, 70)
	require.NoError(t, err)
	require.True(t, ok)
	quota, err := GetUserQuota(user.Id, false)
	require.NoError(t, err)
	assert.Zero(t, quota)
	ok, err = ForfeitUserQuota(user.Id, 70)
	require.NoError(t, err)
	assert.False(t, ok)
	batchUpdate()
	assert.Zero(t, getUserQuotaFromDB(t, user.Id))
	idleUser := createReserveTestUser(t, 50)
	ok, err = ForfeitUserQuota(idleUser.Id, 50)
	require.NoError(t, err)
	require.True(t, ok)
	assert.Zero(t, getUserQuotaFromDB(t, idleUser.Id), "forfeiture persists immediately so idle users can check in")
	server.Close()
	ok, err = ForfeitUserQuota(user.Id, 30)
	require.Error(t, err, "cache failures must not fall back to potentially stale database quota")
	assert.False(t, ok)
	assert.Zero(t, getUserQuotaFromDB(t, user.Id))
}

func TestForfeitUserQuotaRestoresBalanceWhenPersistenceFails(t *testing.T) {
	resetBatchUpdateTestState(t)
	useUserCacheMiniRedis(t)
	user := createReserveTestUser(t, 100)
	_, err := GetUserCache(user.Id)
	require.NoError(t, err)
	persistErr := errors.New("forfeiture database unavailable")
	require.NoError(t, DB.Callback().Update().Before("gorm:update").Register("test:forfeiture-failure", func(tx *gorm.DB) {
		tx.AddError(persistErr)
	}))
	t.Cleanup(func() { DB.Callback().Update().Remove("test:forfeiture-failure") })
	ok, err := ForfeitUserQuota(user.Id, 100)
	require.ErrorIs(t, err, persistErr)
	assert.False(t, ok)
	quota, err := GetUserQuota(user.Id, false)
	require.NoError(t, err)
	assert.Equal(t, 100, quota, "failed persistence must restore the confirmed quota in cache")
	assert.Equal(t, 100, getUserQuotaFromDB(t, user.Id))
}
