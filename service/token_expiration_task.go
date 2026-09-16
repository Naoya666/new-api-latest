package service

import (
	"context"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

type tokenExpirationPayload struct {
	Boundary     int64  `json:"boundary"`
	BoundaryDate string `json:"boundary_date"`
	CatchUp      bool   `json:"catch_up"`
}

type tokenExpirationHandler struct{}

func (tokenExpirationHandler) Type() string {
	return model.SystemTaskTypeTokenExpiration
}

func (tokenExpirationHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	startedAt := time.Now()
	payload := tokenExpirationPayload{}
	if err := task.DecodePayload(&payload); err != nil {
		failSystemTask(task, runnerID, err)
		return
	}
	if payload.Boundary <= 0 || payload.BoundaryDate == "" {
		failSystemTask(task, runnerID, fmt.Errorf("token expiration boundary is required"))
		return
	}

	stats, err := model.ExpireTokensCreatedBefore(ctx, payload.Boundary)
	if err == nil && stats.CacheFailureCount > 0 {
		err = fmt.Errorf("%d token cache invalidations failed", stats.CacheFailureCount)
	}
	logger.LogInfo(ctx, fmt.Sprintf(
		"token periodic expiration: boundary_date=%s boundary=%d batches=%d scanned=%d deleted=%d cache_failures=%d database_failures=%d catch_up=%t duration=%s",
		payload.BoundaryDate, payload.Boundary, stats.Batches, stats.Scanned, stats.Deleted,
		stats.CacheFailureCount, stats.DatabaseFailures, payload.CatchUp, time.Since(startedAt),
	))
	if err != nil {
		if finishErr := model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusFailed, stats, err.Error()); finishErr != nil {
			logSystemTaskLockError(ctx, task, finishErr)
		}
		return
	}
	if err := model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, stats, ""); err != nil {
		logSystemTaskLockError(ctx, task, err)
	}
}

func init() {
	RegisterSystemTaskHandler(tokenExpirationHandler{})
}

func scheduleTokenExpirationTask(now time.Time) {
	settings := operation_setting.GetTokenSetting()
	if !settings.PeriodicExpirationEnabled {
		return
	}
	boundary, boundaryDate, err := operation_setting.TokenExpirationBoundary(now)
	if err != nil {
		logger.LogWarn(context.Background(), fmt.Sprintf("token expiration scheduler boundary failed: %v", err))
		return
	}
	taskID := "token_expiration_" + boundaryDate
	if existing, lookupErr := model.GetSystemTaskByTaskID(taskID); lookupErr != nil {
		logger.LogWarn(context.Background(), fmt.Sprintf("token expiration scheduler lookup failed: %v", lookupErr))
		return
	} else if existing != nil {
		if existing.Status == model.SystemTaskStatusFailed && now.Unix()-existing.UpdatedAt >= 60 {
			if _, retryErr := model.RetryFailedSystemTask(taskID); retryErr != nil {
				logger.LogWarn(context.Background(), fmt.Sprintf("token expiration scheduler retry failed: date=%s err=%v", boundaryDate, retryErr))
			}
		}
		return
	}
	payload := tokenExpirationPayload{
		Boundary: boundary.Unix(), BoundaryDate: boundaryDate,
		CatchUp: now.Sub(boundary) >= time.Minute,
	}
	if _, err := model.CreateSystemTaskWithID(taskID, model.SystemTaskTypeTokenExpiration, payload, model.TokenExpirationStats{}); err != nil {
		if existing, lookupErr := model.GetSystemTaskByTaskID(taskID); lookupErr == nil && existing != nil {
			return
		}
		logger.LogWarn(context.Background(), fmt.Sprintf("token expiration scheduler create failed: date=%s err=%v", boundaryDate, err))
	}
}
