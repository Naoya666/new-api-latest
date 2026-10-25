package service

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

const BrowserReviewCookieName = "new_api_browser_review"
const browserReviewCookieTTL = 180 * 24 * time.Hour

func BrowserReviewEnabled() bool { return os.Getenv("BROWSER_REVIEW_ENABLED") != "false" }

// BrowserReviewCookie authenticates an observation identifier, not a user.
// Reuse is expected across logout/account switches; it must never authorize access.
func BrowserReviewCookie(value string, now time.Time) (string, bool, error) {
	parts := strings.Split(value, ".")
	if len(parts) == 3 && len(parts[0]) == 43 {
		issued, err := strconv.ParseInt(parts[1], 10, 64)
		signature, sigErr := hex.DecodeString(parts[2])
		mac := hmac.New(sha256.New, []byte(common.SessionSecret))
		mac.Write([]byte("browser-review-v1:" + parts[0] + "." + parts[1]))
		if err == nil && sigErr == nil && issued <= now.Unix() && issued > now.Add(-browserReviewCookieTTL).Unix() && hmac.Equal(signature, mac.Sum(nil)) {
			return value, true, nil
		}
	}
	random := make([]byte, 32)
	if _, err := rand.Read(random); err != nil {
		return "", false, err
	}
	payload := base64.RawURLEncoding.EncodeToString(random) + "." + strconv.FormatInt(now.Unix(), 10)
	mac := hmac.New(sha256.New, []byte(common.SessionSecret))
	mac.Write([]byte("browser-review-v1:" + payload))
	return payload + "." + hex.EncodeToString(mac.Sum(nil)), false, nil
}

// RecordBrowserReview is deliberately fail-open and is called only after the
// business operation succeeds. Personal access token clients cannot create browser evidence.
func RecordBrowserReview(c *gin.Context, userId, actorRole int, action string, tokenId int) {
	if !BrowserReviewEnabled() || c.GetBool("use_access_token") || userId <= 0 {
		return
	}
	now := time.Now()
	cookieName := BrowserReviewCookieName
	if common.SessionCookieSecure || c.Request.TLS != nil {
		cookieName = "__Host-" + cookieName
	}
	raw, _ := c.Cookie(cookieName)
	value, returned, err := BrowserReviewCookie(raw, now)
	if err != nil {
		common.SysError("browser review cookie generation failed: " + err.Error())
		return
	}
	if !returned {
		c.Header("Cache-Control", "no-store")
		http.SetCookie(c.Writer, &http.Cookie{Name: cookieName, Value: value, Path: "/", MaxAge: int(browserReviewCookieTTL / time.Second), Expires: now.Add(browserReviewCookieTTL), HttpOnly: true, Secure: common.SessionCookieSecure || c.Request.TLS != nil, SameSite: http.SameSiteLaxMode})
	}
	digest := sha256.Sum256([]byte(value))
	ua := []rune(c.Request.UserAgent())
	if len(ua) > 512 {
		ua = ua[:512]
	}
	event := model.BrowserReviewEvent{BrowserRef: hex.EncodeToString(digest[:]), UserId: userId, ActorRole: actorRole, CreatedAt: now.Unix(), Action: action, TokenId: tokenId, Returned: returned, Ip: c.ClientIP(), UserAgent: string(ua)}
	if model.DB == nil {
		common.SysError("browser review storage unavailable")
		return
	}
	if err := model.DB.Create(&event).Error; err != nil {
		common.SysError("browser review write failed: " + err.Error())
		return
	}
}
