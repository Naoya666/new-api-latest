package model

import (
	"errors"
	"fmt"
	"net/http/httptest"
	"os"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestAPIIPLoggingPolicy(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			dbType := common.DatabaseTypeSQLite
			switch dialect {
			case "sqlite":
				driver = sqlite.Open(":memory:")
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN is not configured")
				}
				driver, dbType = mysql.Open(dsn), common.DatabaseTypeMySQL
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN is not configured")
				}
				driver, dbType = postgres.Open(dsn), common.DatabaseTypePostgreSQL
			}
			db, err := gorm.Open(driver, &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(1)
			previousDB, previousLogDB, previousOptions := DB, LOG_DB, common.OptionMap
			previousMain, previousLog := common.MainDatabaseType(), common.LogDatabaseType()
			previousRedis, previousExport, previousConsume := common.RedisEnabled, common.DataExportEnabled, common.LogConsumeEnabled
			DB, LOG_DB = db, db
			common.SetDatabaseTypes(dbType, dbType)
			common.RedisEnabled, common.DataExportEnabled, common.LogConsumeEnabled = false, false, true
			common.OptionMap = map[string]string{}
			t.Cleanup(func() {
				DB, LOG_DB, common.OptionMap = previousDB, previousLogDB, previousOptions
				common.SetDatabaseTypes(previousMain, previousLog)
				common.RedisEnabled, common.DataExportEnabled, common.LogConsumeEnabled = previousRedis, previousExport, previousConsume
				require.NoError(t, sqlDB.Close())
			})
			// Dedicated test databases only. There are no schema changes for this option.
			require.NoError(t, db.Migrator().DropTable(&Task{}, &Log{}, &User{}, &Option{}))
			require.NoError(t, db.AutoMigrate(&User{}, &Log{}, &Option{}, &Task{}))
			user := &User{Username: "ip-policy", AffCode: "ip-policy", Setting: `{"record_ip_log":false}`}
			require.NoError(t, db.Create(user).Error)
			assert.False(t, ShouldRecordAPIIP(user.Id), "missing global option defaults to false")

			for _, global := range []bool{false, true} {
				for _, personal := range []bool{false, true} {
					t.Run(fmt.Sprintf("global=%t/personal=%t", global, personal), func(t *testing.T) {
						setting := fmt.Sprintf(`{"record_ip_log":%t}`, personal)
						require.NoError(t, db.Model(user).Update("setting", setting).Error)
						require.NoError(t, UpdateOption("GlobalApiIPLogEnabled", strconv.FormatBool(global)))
						for _, connection := range []struct {
							remote    string
							forwarded string
							trusted   []string
							ip        string
						}{
							{remote: "198.51.100.23:1234", forwarded: "203.0.113.99", ip: "198.51.100.23"},
							{remote: "[2001:db8::23]:1234", forwarded: "203.0.113.99", ip: "2001:db8::23"},
							{remote: "10.0.0.1:1234", forwarded: "2001:db8::23", trusted: []string{"10.0.0.1"}, ip: "2001:db8::23"},
						} {
							engine := gin.New()
							require.NoError(t, engine.SetTrustedProxies(connection.trusted))
							engine.POST("/api-call", func(c *gin.Context) {
								c.Set("username", user.Username)
								RecordConsumeLog(c, user.Id, RecordConsumeLogParams{Other: NewLogOther()})
								RecordErrorLog(c, user.Id, 0, "", "", "upstream failure", 0, 0, false, "", NewLogOther())
								task := &Task{TaskID: "ip-policy", PrivateData: TaskPrivateData{ClientIP: APIClientIP(c, user.Id)}}
								require.NoError(t, db.Create(task).Error)
								var loaded Task
								require.NoError(t, db.First(&loaded, task.ID).Error)
								RecordTaskBillingLog(RecordTaskBillingLogParams{UserId: user.Id, LogType: LogTypeConsume, ClientIP: loaded.PrivateData.ClientIP, Other: NewLogOther()})
							})
							request := httptest.NewRequest("POST", "/api-call", nil)
							request.RemoteAddr = connection.remote
							request.Header.Set("X-Forwarded-For", connection.forwarded)
							engine.ServeHTTP(httptest.NewRecorder(), request)
							var logs []Log
							require.NoError(t, db.Order("id desc").Limit(3).Find(&logs).Error)
							require.Len(t, logs, 3)
							expectedIP := ""
							if global || personal {
								expectedIP = connection.ip
							}
							for _, log := range logs {
								assert.Equal(t, expectedIP, log.Ip)
							}
						}
						var storedUser User
						require.NoError(t, db.First(&storedUser, user.Id).Error)
						assert.Equal(t, setting, storedUser.Setting, "global policy must not rewrite personal preferences")
					})
				}
			}
			var enabled Option
			require.NoError(t, db.Where(&Option{Key: "GlobalApiIPLogEnabled"}).First(&enabled).Error)
			assert.Equal(t, "true", enabled.Value)
			require.NoError(t, updateOptionMap("GlobalApiIPLogEnabled", "false"))
			require.NoError(t, db.Model(user).Update("setting", `{"record_ip_log":false}`).Error)
			assert.False(t, ShouldRecordAPIIP(user.Id))
			loadOptionsFromDatabase()
			assert.True(t, ShouldRecordAPIIP(user.Id), "database synchronization applies persisted policy")
			for _, invalid := range []string{"", "1", "TRUE", "invalid"} {
				require.Error(t, UpdateOption("GlobalApiIPLogEnabled", invalid))
				assert.True(t, ShouldRecordAPIIP(user.Id), "invalid writes leave the policy unchanged")
			}
			var before []Log
			require.NoError(t, db.Order("id").Find(&before).Error)
			require.NoError(t, UpdateOption("GlobalApiIPLogEnabled", "false"))
			assert.False(t, ShouldRecordAPIIP(user.Id), "disabling the global policy takes effect immediately")
			var after []Log
			require.NoError(t, db.Order("id").Find(&after).Error)
			assert.Equal(t, before, after, "changing the policy must not backfill existing logs")
			require.NoError(t, db.Callback().Update().Before("gorm:update").Register("ip_policy_write_failure", func(tx *gorm.DB) {
				if tx.Statement.Table == "options" {
					tx.AddError(errors.New("option write failed"))
				}
			}))
			require.Error(t, UpdateOption("GlobalApiIPLogEnabled", "true"))
			require.NoError(t, db.Callback().Update().Remove("ip_policy_write_failure"))
			assert.False(t, ShouldRecordAPIIP(user.Id), "failed persistence must not enable the policy")
			var persisted Option
			require.NoError(t, db.Where(&Option{Key: "GlobalApiIPLogEnabled"}).First(&persisted).Error)
			assert.Equal(t, "false", persisted.Value)
		})
	}
}
