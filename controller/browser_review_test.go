package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestBrowserReviewCookie(t *testing.T) {
	now := time.Now().Truncate(time.Second)
	value, returned, err := service.BrowserReviewCookie("", now)
	require.NoError(t, err)
	assert.False(t, returned)
	same, returned, err := service.BrowserReviewCookie(value, now.Add(time.Hour))
	require.NoError(t, err)
	assert.True(t, returned)
	assert.Equal(t, value, same)
	for _, tc := range []struct {
		name, value string
		at          time.Time
	}{
		{"tampered", value[:len(value)-1] + "x", now},
		{"expired", value, now.Add(180 * 24 * time.Hour)},
		{"future", value, now.Add(-time.Second)},
		{"arbitrary", "attacker-chosen-id", now},
	} {
		t.Run(tc.name, func(t *testing.T) {
			replacement, accepted, err := service.BrowserReviewCookie(tc.value, tc.at)
			require.NoError(t, err)
			assert.False(t, accepted)
			assert.NotEqual(t, tc.value, replacement)
		})
	}
	router := gin.New()
	router.GET("/review", middleware.AdminAuth(), GetBrowserReview)
	response := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/review", nil)
	request.AddCookie(&http.Cookie{Name: service.BrowserReviewCookieName, Value: value})
	router.ServeHTTP(response, request)
	assert.NotEqual(t, http.StatusOK, response.Code)
}

func TestBrowserReviewDatabaseMatrix(t *testing.T) {
	for _, engine := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(engine, func(t *testing.T) {
			var dialector gorm.Dialector
			switch engine {
			case "sqlite":
				dialector = sqlite.Open(":memory:")
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN not configured")
				}
				dialector = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN not configured")
				}
				dialector = postgres.New(postgres.Config{DSN: dsn, PreferSimpleProtocol: true})
			}
			db, err := gorm.Open(dialector, &gorm.Config{})
			require.NoError(t, err)
			if engine == "sqlite" {
				var version string
				require.NoError(t, db.Raw("SELECT sqlite_version()").Scan(&version).Error)
				t.Log("SQLite", version)
			}
			sqlDB, err := db.DB()
			require.NoError(t, err)
			t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
			oldDB := model.DB
			model.DB = db
			t.Cleanup(func() { model.DB = oldDB })
			// Existing users stand in for the pre-feature database; the new migration
			// must be additive and leave their data and indexes intact on repeated runs.
			require.NoError(t, db.AutoMigrate(&model.User{}))
			t.Cleanup(func() { _ = db.Migrator().DropTable(&model.BrowserReviewEvent{}, &model.User{}) })
			for _, user := range []model.User{{Id: 1, Username: "review-one", AffCode: "review-one", Role: common.RoleCommonUser}, {Id: 2, Username: "review-two", AffCode: "review-two", Role: common.RoleCommonUser}, {Id: 3, Username: "review-root", AffCode: "review-root", Role: common.RoleRootUser}, {Id: 4, Username: "review-churn", AffCode: "review-churn", Role: common.RoleCommonUser}} {
				require.NoError(t, db.Create(&user).Error)
			}
			for range 2 {
				require.NoError(t, db.AutoMigrate(&model.BrowserReviewEvent{}))
			}
			var users int64
			require.NoError(t, db.Model(&model.User{}).Count(&users).Error)
			assert.EqualValues(t, 4, users)
			for _, index := range []string{"idx_browser_review_ref_time", "idx_browser_review_user_time", "idx_browser_review_events_created_at"} {
				assert.True(t, db.Migrator().HasIndex(&model.BrowserReviewEvent{}, index))
			}
			now := time.Now()
			shared, other, blocked := strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)
			events := []model.BrowserReviewEvent{
				{UserId: 1, BrowserRef: shared, CreatedAt: now.Unix() - 30, Action: "login", Returned: false},
				{UserId: 2, BrowserRef: shared, CreatedAt: now.Unix() - 20, Action: "token_create", TokenId: 42, Returned: true},
				{UserId: 1, BrowserRef: other, CreatedAt: now.Unix() - 10, Action: "login", Returned: true},
				{UserId: 1, BrowserRef: blocked, CreatedAt: now.Unix() - 5, Action: "login", Returned: false},
				{UserId: 3, BrowserRef: other, CreatedAt: now.Unix() - 4, Action: "login", Returned: true},
				{UserId: 2, BrowserRef: other, CreatedAt: now.Add(-31 * 24 * time.Hour).Unix(), Action: "login", Returned: true},
			}
			for _, ref := range []string{strings.Repeat("d", 64), strings.Repeat("e", 64), strings.Repeat("f", 64)} {
				events = append(events, model.BrowserReviewEvent{UserId: 4, BrowserRef: ref, CreatedAt: now.Unix() - 1, Action: "login", Returned: false})
			}
			for i := range events {
				events[i].ActorRole = common.RoleCommonUser
				if events[i].UserId == 3 {
					events[i].ActorRole = common.RoleRootUser
				}
			}
			require.NoError(t, db.Create(&events).Error)
			rows, total, err := model.FindBrowserReviewGroups(common.RoleAdminUser, false, 0, 20, now)
			require.NoError(t, err)
			require.Len(t, rows, 1)
			assert.EqualValues(t, 1, total)
			assert.Equal(t, shared, rows[0].BrowserRef)
			assert.EqualValues(t, 2, rows[0].RelatedCount)
			rows, total, err = model.FindBrowserReviewGroups(common.RoleAdminUser, true, 0, 20, now)
			require.NoError(t, err)
			require.Len(t, rows, 2)
			assert.EqualValues(t, 2, total)
			assert.Equal(t, 4, rows[1].UserId)
			assert.Zero(t, rows[1].RelatedCount)
			assert.EqualValues(t, 3, rows[1].CookieIssuanceCount)
			assert.Equal(t, 1, rows[0].UserId)
			assert.EqualValues(t, 2, rows[0].RelatedCount)
			_, total, err = model.FindBrowserReviewGroups(common.RoleRootUser, false, 0, 1, now)
			require.NoError(t, err)
			assert.EqualValues(t, 2, total)
			rows, total, err = model.FindBrowserReviewGroups(common.RoleAdminUser, false, 1, 1, now)
			require.NoError(t, err)
			assert.Empty(t, rows)
			assert.EqualValues(t, 1, total)

			router := gin.New()
			router.GET("/review", func(c *gin.Context) { c.Set("role", common.RoleAdminUser); GetBrowserReview(c) })
			recorder := httptest.NewRecorder()
			router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/review?browser_ref="+shared, nil))
			var result struct {
				Success bool
				Data    struct {
					Items []model.BrowserReviewEvent
					Total int64
				}
			}
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &result))
			require.True(t, result.Success)
			assert.EqualValues(t, 2, result.Data.Total)
			require.Len(t, result.Data.Items, 2)
			assert.Equal(t, 42, result.Data.Items[0].TokenId)
			recorder = httptest.NewRecorder()
			router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/review?user_id=3", nil))
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &result))
			assert.Zero(t, result.Data.Total)

			// Cookie issuance and subsequent return across account switches are distinct
			// events. PAT clients and disabled collection do not issue or record cookies.
			t.Setenv("BROWSER_REVIEW_ENABLED", "true")
			secure := common.SessionCookieSecure
			common.SessionCookieSecure = true
			t.Cleanup(func() { common.SessionCookieSecure = secure })
			capture := gin.New()
			capture.GET("/capture/:user", func(c *gin.Context) {
				c.Set("use_access_token", c.Query("pat") == "true")
				id := 1
				if c.Param("user") == "2" {
					id = 2
				}
				service.RecordBrowserReview(c, id, common.RoleCommonUser, "login", 0)
				c.Status(http.StatusNoContent)
			})
			first := httptest.NewRecorder()
			capture.ServeHTTP(first, httptest.NewRequest(http.MethodGet, "/capture/1", nil))
			cookies := first.Result().Cookies()
			require.Len(t, cookies, 1)
			assert.True(t, cookies[0].HttpOnly)
			assert.True(t, cookies[0].Secure)
			assert.Equal(t, http.SameSiteLaxMode, cookies[0].SameSite)
			assert.Equal(t, "/", cookies[0].Path)
			assert.Equal(t, "__Host-"+service.BrowserReviewCookieName, cookies[0].Name)
			assert.Empty(t, cookies[0].Domain)
			request := httptest.NewRequest(http.MethodGet, "/capture/2", nil)
			request.AddCookie(cookies[0])
			second := httptest.NewRecorder()
			capture.ServeHTTP(second, request)
			assert.Empty(t, second.Result().Cookies())
			var captured []model.BrowserReviewEvent
			require.NoError(t, db.Where("id > ?", events[len(events)-1].Id).Order("id").Find(&captured).Error)
			require.Len(t, captured, 2)
			assert.Equal(t, captured[0].BrowserRef, captured[1].BrowserRef)
			assert.False(t, captured[0].Returned)
			assert.True(t, captured[1].Returned)
			assert.NotContains(t, fmt.Sprintf("%+v", captured), cookies[0].Value)
			for _, url := range []string{"/capture/1?pat=true", "/capture/1"} {
				if url == "/capture/1" {
					t.Setenv("BROWSER_REVIEW_ENABLED", "false")
				}
				response := httptest.NewRecorder()
				capture.ServeHTTP(response, httptest.NewRequest(http.MethodGet, url, nil))
				assert.Empty(t, response.Result().Cookies())
			}
			var count int64
			require.NoError(t, db.Model(&model.BrowserReviewEvent{}).Where("id > ?", captured[1].Id).Count(&count).Error)
			assert.Zero(t, count)
			require.NoError(t, model.DeleteExpiredBrowserReviewEvents(now))
			require.NoError(t, db.Model(&model.BrowserReviewEvent{}).Where("created_at < ?", now.Add(-model.BrowserReviewRetention).Unix()).Count(&count).Error)
			assert.Zero(t, count)
			// Former root events must not become visible to admins after a role change.
			require.NoError(t, db.Model(&model.User{}).Where("id = ?", 3).Update("role", common.RoleCommonUser).Error)
			query := model.BrowserReviewQuery(db, common.RoleAdminUser, now).Where("browser_review_events.user_id = ?", 3)
			require.NoError(t, query.Count(&count).Error)
			assert.Zero(t, count)
		})
	}
}
