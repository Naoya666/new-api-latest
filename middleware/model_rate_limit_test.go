package middleware

import (
	"context"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestModelRedisRateLimitUsesUTCRegardlessOfLocalTimezone(t *testing.T) {
	redisServer, redisClient := useRateLimitMiniRedis(t)
	previousLocation := time.Local
	time.Local = time.FixedZone("test-utc-plus-eight", 8*60*60)
	t.Cleanup(func() { time.Local = previousLocation })

	ctx := context.Background()
	recordKey := "rateLimit:model-utc-record"
	recordRedisRequest(ctx, redisClient, recordKey, 2)
	recorded, err := redisClient.LIndex(ctx, recordKey, 0).Result()
	require.NoError(t, err)
	recordedAt, err := time.Parse(modelRateLimitTimeFormat, recorded)
	require.NoError(t, err)
	assert.WithinDuration(t, time.Now().UTC(), recordedAt, 2*time.Second)

	checkKey := "rateLimit:model-utc-check"
	withinWindow := time.Now().UTC().Add(-30 * time.Second).Format(modelRateLimitTimeFormat)
	_, err = redisServer.Push(checkKey, withinWindow, withinWindow)
	require.NoError(t, err)
	allowed, err := checkRedisRateLimit(ctx, redisClient, checkKey, 2, 60)
	require.NoError(t, err)
	assert.False(t, allowed, "an existing UTC timestamp inside the window must remain limited on a non-UTC host")
}

func TestModelRPMRejectionsAreRecordedForBothBackends(t *testing.T) {
	for _, backend := range []string{"memory", "redis"} {
		for _, kind := range []string{"total", "success"} {
			t.Run(backend+"/"+kind, func(t *testing.T) {
				db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
				require.NoError(t, err)
				sqlDB, err := db.DB()
				require.NoError(t, err)
				require.NoError(t, db.AutoMigrate(&model.Log{}))
				previousDB, previousLogDB, previousRedis := model.DB, model.LOG_DB, common.RedisEnabled
				previousDuration := setting.ModelRequestRateLimitDurationMinutes
				model.DB, model.LOG_DB = db, db
				common.RedisEnabled = false
				setting.ModelRequestRateLimitDurationMinutes = 1
				t.Cleanup(func() {
					model.DB, model.LOG_DB = previousDB, previousLogDB
					common.RedisEnabled = previousRedis
					setting.ModelRequestRateLimitDurationMinutes = previousDuration
					require.NoError(t, sqlDB.Close())
				})
				common.OptionMapRWMutex.Lock()
				previousOptions := common.OptionMap
				common.OptionMap = map[string]string{"GlobalApiIPLogEnabled": "true"}
				common.OptionMapRWMutex.Unlock()
				t.Cleanup(func() {
					common.OptionMapRWMutex.Lock()
					common.OptionMap = previousOptions
					common.OptionMapRWMutex.Unlock()
				})
				total, success, userID := 1, 10, 910
				if kind == "success" {
					total, success, userID = 0, 1, 911
				}
				var handler gin.HandlerFunc
				if backend == "redis" {
					useRateLimitMiniRedis(t)
					handler = redisRateLimitHandler(60, total, success)
				} else {
					handler = memoryRateLimitHandler(60, total, success)
				}
				router := gin.New()
				require.NoError(t, router.SetTrustedProxies(nil))
				router.GET("/limited", func(c *gin.Context) {
					c.Set("id", userID)
					c.Set("username", "rpm-user")
					c.Set("token_id", 17)
					c.Set("token_name", "test-key")
				}, handler, func(c *gin.Context) { c.Status(http.StatusOK) })
				assert.Equal(t, http.StatusOK, performRateLimitRequest(router, "/limited", "203.0.113.10:12345").Code)
				assert.Equal(t, http.StatusTooManyRequests, performRateLimitRequest(router, "/limited", "203.0.113.10:12345").Code)
				var logs []model.Log
				require.NoError(t, db.Find(&logs).Error)
				require.Len(t, logs, 1)
				assert.Equal(t, "203.0.113.10", logs[0].Ip)
				assert.Equal(t, userID, logs[0].UserId)
				assert.Equal(t, 17, logs[0].TokenId)
				assert.Equal(t, 1, model.AggregateSuspiciousActivity(logs)[userID].RPMRejects)
				// An upstream rejection that reaches the handler must not get this marker.
				upstream := gin.New()
				upstream.GET("/upstream", func(c *gin.Context) { c.Set("id", userID+100) }, handler, func(c *gin.Context) { c.Status(http.StatusTooManyRequests) })
				recorder := httptest.NewRecorder()
				upstream.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/upstream", nil))
				require.NoError(t, db.Find(&logs).Error)
				assert.Len(t, logs, 1)
			})
		}
	}
}
