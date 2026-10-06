package model

import (
	"errors"
	"fmt"
	"math"
	"math/rand"
	"sort"
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
	"gorm.io/gorm"
)

var (
	ErrCheckinDisabled        = errors.New("check-in is disabled")
	ErrCheckinAlreadyDone     = errors.New("check-in already completed today")
	ErrCheckinQuotaIneligible = errors.New("quota is not below the check-in threshold")
	ErrCheckinUnavailable     = errors.New("check-in is temporarily unavailable")
)

// Checkin 签到记录
type Checkin struct {
	Id           int    `json:"id" gorm:"primaryKey;autoIncrement"`
	UserId       int    `json:"user_id" gorm:"not null;uniqueIndex:idx_user_checkin_date"`
	CheckinDate  string `json:"checkin_date" gorm:"type:varchar(10);not null;uniqueIndex:idx_user_checkin_date"` // 格式: YYYY-MM-DD
	QuotaAwarded int    `json:"quota_awarded" gorm:"not null"`
	CreatedAt    int64  `json:"created_at" gorm:"bigint"`
}

// CheckinRecord 用于API返回的签到记录（不包含敏感字段）
type CheckinRecord struct {
	CheckinDate  string `json:"checkin_date"`
	QuotaAwarded int    `json:"quota_awarded"`
}

func (Checkin) TableName() string {
	return "checkins"
}

// GetUserCheckinRecords 获取用户在指定日期范围内的签到记录
func GetUserCheckinRecords(userId int, startDate, endDate string) ([]Checkin, error) {
	var records []Checkin
	err := DB.Where("user_id = ? AND checkin_date >= ? AND checkin_date <= ?",
		userId, startDate, endDate).
		Order("checkin_date DESC").
		Find(&records).Error
	return records, err
}

// HasCheckedInToday 检查用户今天是否已签到
func HasCheckedInToday(userId int) (bool, error) {
	setting := *operation_setting.GetCheckinSetting()
	location, err := time.LoadLocation(setting.Timezone)
	if err != nil {
		return false, err
	}
	today := time.Now().In(location).Format("2006-01-02")
	var count int64
	err = DB.Model(&Checkin{}).
		Where("user_id = ? AND checkin_date = ?", userId, today).
		Count(&count).Error
	return count > 0, err
}

// UserCheckin 执行用户签到
func UserCheckin(userId int) (*Checkin, error) {
	setting := *operation_setting.GetCheckinSetting()
	if !setting.Enabled {
		return nil, ErrCheckinDisabled
	}
	if err := setting.Validate(); err != nil || setting.MaxQuota > math.MaxInt-setting.QuotaThreshold+1 {
		return nil, fmt.Errorf("%w: invalid configuration", ErrCheckinUnavailable)
	}
	location, _ := time.LoadLocation(setting.Timezone)

	// 计算随机额度奖励
	quotaAwarded := setting.MinQuota
	if setting.MaxQuota > setting.MinQuota {
		quotaAwarded = setting.MinQuota + rand.Intn(setting.MaxQuota-setting.MinQuota+1)
	}

	now := time.Now()
	today := now.In(location).Format("2006-01-02")
	checkin := &Checkin{
		UserId:       userId,
		CheckinDate:  today,
		QuotaAwarded: quotaAwarded,
		CreatedAt:    now.Unix(),
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		result := tx.Model(&User{}).
			Where("id = ? AND quota < ? AND quota <= ?", userId, setting.QuotaThreshold, math.MaxInt-quotaAwarded).
			Update("quota", gorm.Expr("quota + ?", quotaAwarded))
		if result.Error != nil {
			return fmt.Errorf("%w: update quota", ErrCheckinUnavailable)
		}
		if result.RowsAffected != 1 {
			return ErrCheckinQuotaIneligible
		}
		if err := tx.Create(checkin).Error; err != nil {
			var count int64
			if countErr := tx.Model(&Checkin{}).Where("user_id = ? AND checkin_date = ?", userId, today).Count(&count).Error; countErr == nil && count > 0 {
				return ErrCheckinAlreadyDone
			}
			return fmt.Errorf("%w: create record", ErrCheckinUnavailable)
		}
		return nil
	})

	if err != nil {
		if errors.Is(err, ErrCheckinUnavailable) {
			var count int64
			if queryErr := DB.Model(&Checkin{}).Where("user_id = ? AND checkin_date = ?", userId, today).Count(&count).Error; queryErr == nil && count > 0 {
				return nil, ErrCheckinAlreadyDone
			}
		}
		return nil, err
	}

	// 事务成功后，异步更新缓存
	go func() {
		_ = cacheIncrUserQuota(userId, int64(quotaAwarded))
	}()

	return checkin, nil
}

// GetUserCheckinStats 获取用户签到统计信息
func GetUserCheckinStats(userId int, month string) (map[string]any, error) {
	// 获取指定月份的所有签到记录
	startDate := month + "-01"
	endDate := month + "-31"

	records, err := GetUserCheckinRecords(userId, startDate, endDate)
	if err != nil {
		return nil, err
	}

	// 转换为不包含敏感字段的记录
	checkinRecords := make([]CheckinRecord, len(records))
	for i, r := range records {
		checkinRecords[i] = CheckinRecord{
			CheckinDate:  r.CheckinDate,
			QuotaAwarded: r.QuotaAwarded,
		}
	}

	// 检查今天是否已签到
	hasCheckedToday, err := HasCheckedInToday(userId)
	if err != nil {
		return nil, err
	}

	// 获取用户所有时间的签到统计
	var totalCheckins int64
	var totalQuota int64
	if err := DB.Model(&Checkin{}).Where("user_id = ?", userId).Count(&totalCheckins).Error; err != nil {
		return nil, err
	}
	if err := DB.Model(&Checkin{}).Where("user_id = ?", userId).Select("COALESCE(SUM(quota_awarded), 0)").Scan(&totalQuota).Error; err != nil {
		return nil, err
	}

	return map[string]any{
		"total_quota":      totalQuota,      // 所有时间累计获得的额度
		"total_checkins":   totalCheckins,   // 所有时间累计签到次数
		"checkin_count":    len(records),    // 本月签到次数
		"checked_in_today": hasCheckedToday, // 今天是否已签到
		"records":          checkinRecords,  // 本月签到记录详情（不含id和user_id）
	}, nil
}

// CheckinLeaderboardItem 单条排行榜记录
type CheckinLeaderboardItem struct {
	Rank         int    `json:"rank"`
	UserId       int    `json:"user_id"`
	Username     string `json:"username"`
	DisplayName  string `json:"display_name"`
	QuotaAwarded int    `json:"quota_awarded"`
	CreatedAt    int64  `json:"created_at"`
	CheckinTime  string `json:"checkin_time"`
}

// StampMasterItem 集章全勤榜记录
type StampMasterItem struct {
	Rank            int    `json:"rank"`
	UserId          int    `json:"user_id"`
	Username        string `json:"username"`
	DisplayName     string `json:"display_name"`
	Streak          int    `json:"streak"`
	LastCheckinDate string `json:"last_checkin_date"`
}

// UserTodayReport 个人专属今日战报
type UserTodayReport struct {
	CheckedInToday    bool   `json:"checked_in_today"`
	TodayQuota        int    `json:"today_quota"`
	TodayRank         int    `json:"today_rank"`
	TodayTotalUsers   int    `json:"today_total_users"`
	BeatPercentage    int    `json:"beat_percentage"`
	FortuneTier       string `json:"fortune_tier"`  // "great", "medium", "small"
	FortuneTitle      string `json:"fortune_title"` // "大吉", "中吉", "小吉"
	FortuneText       string `json:"fortune_text"`  // 签文评语
	ConsecutiveStreak int    `json:"consecutive_streak"`
	CheckinTime       string `json:"checkin_time"`
	CreatedAt         int64  `json:"created_at"`
}

// CheckinLeaderboardData 排行榜聚合数据
type CheckinLeaderboardData struct {
	UserReport   UserTodayReport          `json:"user_report"`
	TopLucky     []CheckinLeaderboardItem `json:"top_lucky"`
	EarlyBird    []CheckinLeaderboardItem `json:"early_bird"`
	StampMasters []StampMasterItem        `json:"stamp_masters"`
	TodayDate    string                   `json:"today_date"`
}

// CalculateCheckinFortune 根据当天摇到的额度匹配黑猫克罗的每日签文
func CalculateCheckinFortune(quotaAwarded, minQuota, maxQuota int) (tier, title, text string) {
	// 当处于默认或标准 80~90 范围时直接按指定区间匹配
	if minQuota == 80 && maxQuota == 90 {
		switch {
		case quotaAwarded >= 88:
			return "great", "大吉", "仿佛碰到了黑猫的尾巴，空气中弥漫着热巧克力的甜香。"
		case quotaAwarded >= 84:
			return "medium", "中吉", "夜行电车平稳前行，车窗外能隐约望见萌放的樱花。"
		default:
			return "small", "小吉", "呜~好像被坏孩子诅咒了呢，继续加油吧！"
		}
	}

	span := maxQuota - minQuota
	if span <= 0 {
		return "great", "大吉", "仿佛碰到了黑猫的尾巴，空气中弥漫着热巧克力的甜香。"
	}
	ratio := float64(quotaAwarded-minQuota) / float64(span)
	switch {
	case ratio >= 0.75:
		return "great", "大吉", "仿佛碰到了黑猫的尾巴，空气中弥漫着热巧克力的甜香。"
	case ratio >= 0.35:
		return "medium", "中吉", "夜行电车平稳前行，车窗外能隐约望见萌放的樱花。"
	default:
		return "small", "小吉", "呜~好像被坏孩子诅咒了呢，继续加油吧！"
	}
}

func computeConsecutiveCheckinStreak(dateSet map[string]bool, today, yesterday string, location *time.Location) int {
	var currentDay time.Time
	if dateSet[today] {
		currentDay, _ = time.ParseInLocation("2006-01-02", today, location)
	} else if dateSet[yesterday] {
		currentDay, _ = time.ParseInLocation("2006-01-02", yesterday, location)
	} else {
		return 0
	}

	streak := 0
	for {
		dayStr := currentDay.Format("2006-01-02")
		if !dateSet[dayStr] {
			break
		}
		streak++
		currentDay = currentDay.AddDate(0, 0, -1)
	}
	return streak
}

// GetCheckinLeaderboard 获取签到排行榜数据与用户专属战报
func GetCheckinLeaderboard(userId int) (*CheckinLeaderboardData, error) {
	setting := *operation_setting.GetCheckinSetting()
	if !setting.Enabled {
		return nil, ErrCheckinDisabled
	}
	location, err := time.LoadLocation(setting.Timezone)
	if err != nil {
		return nil, ErrCheckinUnavailable
	}

	now := time.Now().In(location)
	today := now.Format("2006-01-02")
	yesterday := now.AddDate(0, 0, -1).Format("2006-01-02")

	// 1. 今日欧气榜 (Top 10)
	var topLuckyCheckins []Checkin
	if err := DB.Where("checkin_date = ?", today).
		Order("quota_awarded DESC, created_at ASC").
		Limit(10).
		Find(&topLuckyCheckins).Error; err != nil {
		return nil, err
	}

	// 2. 早班列车榜 (Top 10)
	var earlyBirdCheckins []Checkin
	if err := DB.Where("checkin_date = ?", today).
		Order("created_at ASC").
		Limit(10).
		Find(&earlyBirdCheckins).Error; err != nil {
		return nil, err
	}

	// 3. 今日签到总人数
	var totalCheckedInToday int64
	if err := DB.Model(&Checkin{}).Where("checkin_date = ?", today).Count(&totalCheckedInToday).Error; err != nil {
		return nil, err
	}

	// 4. 集章全勤榜 (活跃连签用户)
	var candidateUserIds []int
	if err := DB.Model(&Checkin{}).
		Where("checkin_date IN ?", []string{today, yesterday}).
		Distinct().
		Pluck("user_id", &candidateUserIds).Error; err != nil {
		return nil, err
	}

	hasCurrentUser := false
	for _, id := range candidateUserIds {
		if id == userId {
			hasCurrentUser = true
			break
		}
	}
	if !hasCurrentUser {
		candidateUserIds = append(candidateUserIds, userId)
	}

	type userCheckinDateRow struct {
		UserId      int    `gorm:"column:user_id"`
		CheckinDate string `gorm:"column:checkin_date"`
	}
	var dateRecords []userCheckinDateRow
	if len(candidateUserIds) > 0 {
		if err := DB.Model(&Checkin{}).
			Select("user_id, checkin_date").
			Where("user_id IN ?", candidateUserIds).
			Order("user_id ASC, checkin_date DESC").
			Find(&dateRecords).Error; err != nil {
			return nil, err
		}
	}

	userDates := make(map[int]map[string]bool)
	userLastDate := make(map[int]string)
	for _, r := range dateRecords {
		if userDates[r.UserId] == nil {
			userDates[r.UserId] = make(map[string]bool)
			userLastDate[r.UserId] = r.CheckinDate
		}
		userDates[r.UserId][r.CheckinDate] = true
	}

	type streakEntry struct {
		userId   int
		streak   int
		lastDate string
	}
	var streakList []streakEntry
	var currentUserStreak int
	for _, cid := range candidateUserIds {
		st := computeConsecutiveCheckinStreak(userDates[cid], today, yesterday, location)
		if cid == userId {
			currentUserStreak = st
		}
		if st > 0 {
			streakList = append(streakList, streakEntry{
				userId:   cid,
				streak:   st,
				lastDate: userLastDate[cid],
			})
		}
	}

	sort.Slice(streakList, func(i, j int) bool {
		if streakList[i].streak != streakList[j].streak {
			return streakList[i].streak > streakList[j].streak
		}
		if streakList[i].lastDate != streakList[j].lastDate {
			return streakList[i].lastDate > streakList[j].lastDate
		}
		return streakList[i].userId < streakList[j].userId
	})

	topStreakCount := min(len(streakList), 10)
	topStreakCandidates := streakList[:topStreakCount]

	// 5. 聚合所有需要查询的用户 ID
	allUserIdsMap := make(map[int]bool)
	for _, c := range topLuckyCheckins {
		allUserIdsMap[c.UserId] = true
	}
	for _, c := range earlyBirdCheckins {
		allUserIdsMap[c.UserId] = true
	}
	for _, s := range topStreakCandidates {
		allUserIdsMap[s.userId] = true
	}
	allUserIdsMap[userId] = true

	userIds := make([]int, 0, len(allUserIdsMap))
	for id := range allUserIdsMap {
		userIds = append(userIds, id)
	}

	userMap := make(map[int]User)
	if len(userIds) > 0 {
		var users []User
		if err := DB.Select("id, username, display_name").Where("id IN ?", userIds).Find(&users).Error; err != nil {
			return nil, err
		}
		for _, u := range users {
			userMap[u.Id] = u
		}
	}

	// 6. 构造 TopLucky 结果
	topLuckyItems := make([]CheckinLeaderboardItem, len(topLuckyCheckins))
	for i, c := range topLuckyCheckins {
		u := userMap[c.UserId]
		topLuckyItems[i] = CheckinLeaderboardItem{
			Rank:         i + 1,
			UserId:       c.UserId,
			Username:     u.Username,
			DisplayName:  u.DisplayName,
			QuotaAwarded: c.QuotaAwarded,
			CreatedAt:    c.CreatedAt,
			CheckinTime:  time.Unix(c.CreatedAt, 0).In(location).Format("15:04:05"),
		}
	}

	// 7. 构造 EarlyBird 结果
	earlyBirdItems := make([]CheckinLeaderboardItem, len(earlyBirdCheckins))
	for i, c := range earlyBirdCheckins {
		u := userMap[c.UserId]
		earlyBirdItems[i] = CheckinLeaderboardItem{
			Rank:         i + 1,
			UserId:       c.UserId,
			Username:     u.Username,
			DisplayName:  u.DisplayName,
			QuotaAwarded: c.QuotaAwarded,
			CreatedAt:    c.CreatedAt,
			CheckinTime:  time.Unix(c.CreatedAt, 0).In(location).Format("15:04:05"),
		}
	}

	// 8. 构造 StampMasters 结果
	stampMasterItems := make([]StampMasterItem, topStreakCount)
	for i, s := range topStreakCandidates {
		u := userMap[s.userId]
		stampMasterItems[i] = StampMasterItem{
			Rank:            i + 1,
			UserId:          s.userId,
			Username:        u.Username,
			DisplayName:     u.DisplayName,
			Streak:          s.streak,
			LastCheckinDate: s.lastDate,
		}
	}

	// 9. 构造用户今日战报
	var userReport UserTodayReport
	userReport.ConsecutiveStreak = currentUserStreak
	userReport.TodayTotalUsers = int(totalCheckedInToday)

	var myCheckin Checkin
	if err := DB.Where("user_id = ? AND checkin_date = ?", userId, today).First(&myCheckin).Error; err == nil {
		userReport.CheckedInToday = true
		userReport.TodayQuota = myCheckin.QuotaAwarded
		userReport.CreatedAt = myCheckin.CreatedAt
		userReport.CheckinTime = time.Unix(myCheckin.CreatedAt, 0).In(location).Format("15:04:05")

		var higherCount int64
		_ = DB.Model(&Checkin{}).
			Where("checkin_date = ? AND (quota_awarded > ? OR (quota_awarded = ? AND created_at < ?))",
				today, myCheckin.QuotaAwarded, myCheckin.QuotaAwarded, myCheckin.CreatedAt).
			Count(&higherCount).Error
		userReport.TodayRank = int(higherCount) + 1

		if totalCheckedInToday <= 1 {
			userReport.BeatPercentage = 100
		} else {
			beaten := totalCheckedInToday - int64(userReport.TodayRank)
			pct := int(math.Round(float64(beaten) / float64(totalCheckedInToday-1) * 100))
			if pct < 0 {
				pct = 0
			}
			if pct > 100 {
				pct = 100
			}
			userReport.BeatPercentage = pct
		}

		tier, title, text := CalculateCheckinFortune(myCheckin.QuotaAwarded, setting.MinQuota, setting.MaxQuota)
		userReport.FortuneTier = tier
		userReport.FortuneTitle = title
		userReport.FortuneText = text
	}

	return &CheckinLeaderboardData{
		UserReport:   userReport,
		TopLucky:     topLuckyItems,
		EarlyBird:    earlyBirdItems,
		StampMasters: stampMasterItems,
		TodayDate:    today,
	}, nil
}
