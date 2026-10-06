/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { useEffect, useState, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Dialog } from "@/components/dialog";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconBadge } from "@/components/ui/icon-badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { formatQuotaWithCurrency } from "@/lib/currency";
import dayjs from "@/lib/dayjs";
import { handleServerError } from "@/lib/handle-server-error";
import { createServerError } from "@/lib/server-error-message";
import { cn } from "@/lib/utils";
import { useSystemConfigStore } from "@/stores/system-config-store";

import { getCheckinStatus, performCheckin } from "../api";
import type { CheckinRecord } from "../types";

interface CheckinCalendarCardProps {
  checkinEnabled: boolean;
  turnstileEnabled: boolean;
  turnstileSiteKey: string;
}

export function CheckinCalendarCard({
  checkinEnabled,
  turnstileEnabled,
  turnstileSiteKey,
}: CheckinCalendarCardProps) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  useSystemConfigStore((state) => state.config.currency);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [checkinLoading, setCheckinLoading] = useState(false);
  const [turnstileModalVisible, setTurnstileModalVisible] = useState(false);
  const [turnstileWidgetKey, setTurnstileWidgetKey] = useState(0);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(false);

  const currentMonthStr = useMemo(() => {
    const y = currentMonth.getFullYear();
    const m = String(currentMonth.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }, [currentMonth]);

  // Fetch checkin status
  /* eslint-disable @tanstack/query/exhaustive-deps */
  const {
    data: checkinData,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["checkin-status", currentMonthStr],
    queryFn: async () => {
      const res = await getCheckinStatus(currentMonthStr);
      if (res.success && res.data) {
        return res.data;
      }
      throw createServerError(res, t("Failed to fetch checkin status"));
    },
    enabled: checkinEnabled,
    staleTime: 30000,
  });
  /* eslint-enable @tanstack/query/exhaustive-deps */

  const checkinRecordsMap = useMemo(() => {
    const map: Record<string, number> = {};
    const records = checkinData?.stats?.records || [];
    records.forEach((record: CheckinRecord) => {
      map[record.checkin_date] = record.quota_awarded;
    });
    return map;
  }, [checkinData?.stats?.records]);

  const monthlyQuota = useMemo(() => {
    const records = checkinData?.stats?.records || [];
    return records.reduce(
      (sum: number, record: CheckinRecord) => sum + (record.quota_awarded || 0),
      0,
    );
  }, [checkinData?.stats?.records]);

  let timezoneValid = false;
  let todayString = "";
  if (
    typeof checkinData?.timezone === "string" &&
    checkinData.timezone.trim()
  ) {
    try {
      todayString = new Intl.DateTimeFormat("en-CA", {
        timeZone: checkinData.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      timezoneValid = true;
    } catch {
      // Do not substitute a browser timezone for an invalid server configuration.
    }
  }
  const rulesAvailable =
    !isError &&
    checkinData?.enabled === true &&
    timezoneValid &&
    [
      checkinData.min_quota,
      checkinData.max_quota,
      checkinData.quota_threshold,
    ].every((quota) => Number.isSafeInteger(quota) && quota >= 0) &&
    checkinData.min_quota <= checkinData.max_quota;
  const checkedToday = checkinData?.stats?.checked_in_today === true;
  const canCheckin = rulesAvailable && checkinData?.can_checkin === true;
  let formattedRules: string[] = [];
  if (rulesAvailable && checkinData) {
    const quotas = [
      checkinData.min_quota,
      checkinData.max_quota,
      checkinData.quota_threshold,
    ];
    let locale = i18n.language;
    if (locale === "zhCN") locale = "zh-CN";
    if (locale === "zhTW") locale = "zh-TW";
    const options = {
      digitsLarge: 8,
      digitsSmall: 8,
      abbreviate: false,
      locale,
    };
    const amounts = quotas.map((quota) =>
      formatQuotaWithCurrency(quota, options),
    );
    const zero = formatQuotaWithCurrency(0, options);
    const ambiguousRange = quotas[0] !== quotas[1] && amounts[0] === amounts[1];
    formattedRules = amounts.map((amount, index) => {
      if (
        (index < 2 && ambiguousRange) ||
        (quotas[index] > 0 && amount === zero)
      ) {
        return t("{{amount}} ({{quota}} raw quota units)", {
          amount,
          quota: quotas[index],
        });
      }
      return amount;
    });
  }
  let rewardRule = t("Check-in rules are temporarily unavailable");
  if (rulesAvailable && checkinData) {
    rewardRule =
      checkinData.min_quota === checkinData.max_quota
        ? t("Each check-in grants a fixed {{amount}} in free usage credits", {
            amount: formattedRules[0],
          })
        : t(
            "Each check-in randomly grants {{min}}–{{max}} in free usage credits (inclusive)",
            { min: formattedRules[0], max: formattedRules[1] },
          );
  }

  const todayAward = checkinRecordsMap[todayString];

  const consecutiveStreak = useMemo(() => {
    if (!todayString) return 0;
    const records = checkinData?.stats?.records || [];
    if (records.length === 0) return 0;

    let current = dayjs(todayString);
    if (checkinRecordsMap[todayString] === undefined) {
      current = current.subtract(1, "day");
      if (checkinRecordsMap[current.format("YYYY-MM-DD")] === undefined) {
        return 0;
      }
    }

    let count = 0;
    while (checkinRecordsMap[current.format("YYYY-MM-DD")] !== undefined) {
      count++;
      current = current.subtract(1, "day");
    }
    return count;
  }, [checkinData?.stats?.records, checkinRecordsMap, todayString]);

  const totalStampsThisMonth = useMemo(() => {
    return Object.keys(checkinRecordsMap).filter((d) =>
      d.startsWith(currentMonthStr),
    ).length;
  }, [checkinRecordsMap, currentMonthStr]);

  useEffect(() => {
    if (initialLoaded) return;
    if (isLoading) return;
    if (!checkinData) return;
    setCollapsed(checkedToday);
    setInitialLoaded(true);
  }, [checkinData, checkedToday, initialLoaded, isLoading]);

  const shouldTriggerTurnstile = useCallback(
    (message?: string) => {
      if (!turnstileEnabled) return false;
      if (typeof message !== "string") return true;
      return message.includes("Turnstile");
    },
    [turnstileEnabled],
  );

  const doCheckin = useCallback(
    async (token?: string) => {
      if (!canCheckin || checkedToday || checkinLoading) return;
      setCheckinLoading(true);
      try {
        const res = await performCheckin(token);
        if (res.success && res.data) {
          const awardedNumber = formatQuotaWithCurrency(
            res.data.quota_awarded,
            { showSymbol: false },
          );
          toast.success(
            t("Received Kuro's Special Chocolate {{amount}}🍫", {
              amount: awardedNumber,
            }),
          );
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["checkin-status"] }),
            queryClient.invalidateQueries({ queryKey: ["checkin-leaderboard"] }),
          ]);
          setTurnstileModalVisible(false);
        } else {
          if (!token && shouldTriggerTurnstile(res.message)) {
            if (!turnstileSiteKey) {
              toast.error(t("Turnstile is enabled but site key is empty."));
              return;
            }
            setTurnstileModalVisible(true);
            return;
          }
          if (token && shouldTriggerTurnstile(res.message)) {
            setTurnstileWidgetKey((v) => v + 1);
          }
          handleServerError(res, t("Check-in failed"));
        }
      } catch (error) {
        handleServerError(error, t("Check-in failed"));
      } finally {
        setCheckinLoading(false);
      }
    },
    [
      canCheckin,
      checkedToday,
      checkinLoading,
      queryClient,
      shouldTriggerTurnstile,
      t,
      turnstileSiteKey,
    ],
  );

  const handlePrevMonth = () => {
    setCurrentMonth(
      new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1),
    );
  };

  const handleNextMonth = () => {
    setCurrentMonth(
      new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1),
    );
  };

  // Build calendar grid
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay(); // 0 = Sunday

    const days: Array<{ date: Date; isCurrentMonth: boolean }> = [];

    // Fill leading empty days
    for (let i = 0; i < startDayOfWeek; i++) {
      const d = new Date(year, month, -startDayOfWeek + i + 1);
      days.push({ date: d, isCurrentMonth: false });
    }

    // Fill current month days
    for (let i = 1; i <= daysInMonth; i++) {
      days.push({ date: new Date(year, month, i), isCurrentMonth: true });
    }

    // Fill trailing empty days to complete the grid
    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let i = 1; i <= remaining; i++) {
        days.push({
          date: new Date(year, month + 1, i),
          isCurrentMonth: false,
        });
      }
    }

    return days;
  }, [currentMonth]);

  const weekDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  if (!checkinEnabled) {
    return null;
  }

  if (isLoading) {
    return (
      <Card data-card-hover="false" className="gap-0 overflow-hidden py-0">
        <div className="p-6" role="status" aria-label={t("Loading...")}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-3 w-56" />
              </div>
            </div>
            <Skeleton className="h-9 w-28 rounded-md" />
          </div>
          <Skeleton className="mt-4 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-full" />
        </div>
      </Card>
    );
  }

  let checkinButtonLabel = t("Check in now");
  if (checkinLoading) {
    checkinButtonLabel = t("Loading...");
  } else if (checkedToday) {
    checkinButtonLabel = t("Checked in");
  } else if (rulesAvailable && !canCheckin) {
    checkinButtonLabel = t("Quota threshold reached");
  }

  return (
    <TooltipProvider delay={100}>
      <Dialog
        open={turnstileModalVisible}
        onOpenChange={(open) => {
          setTurnstileModalVisible(open);
          if (!open) {
            setTurnstileWidgetKey((v) => v + 1);
          }
        }}
        title={t("Security Check")}
        contentClassName="sm:max-w-md"
        contentHeight="auto"
        bodyClassName="space-y-4"
      >
        <div className="text-muted-foreground text-sm">
          {t("Please complete the security check to continue.")}
        </div>
        <div className="flex justify-center py-4">
          <Turnstile
            key={turnstileWidgetKey}
            siteKey={turnstileSiteKey}
            onVerify={(token) => {
              doCheckin(token);
            }}
            onExpire={() => {
              setTurnstileWidgetKey((v) => v + 1);
            }}
          />
        </div>
      </Dialog>

      <Card
        data-card-hover="false"
        className="relative gap-0 overflow-hidden border-pink-200/60 py-0 shadow-xs dark:border-pink-400/20"
      >
        {/* Ticket punched notches on the sides */}
        <div
          className="absolute -left-2.5 top-1/2 size-5 -translate-y-1/2 rounded-full border-r border-dashed border-pink-300/60 bg-background dark:border-pink-400/30"
          aria-hidden="true"
        />
        <div
          className="absolute -right-2.5 top-1/2 size-5 -translate-y-1/2 rounded-full border-l border-dashed border-pink-300/60 bg-background dark:border-pink-400/30"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="border-b p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left whitespace-normal outline-none"
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((v) => !v)}
            >
              <IconBadge
                tone="neutral"
                size="lg"
                className="border-pink-200/60 bg-pink-50/50 text-pink-700 sm:size-11 dark:border-pink-900/60 dark:bg-pink-950/40 dark:text-pink-300"
              >
                <CalendarDays
                  className="h-4 w-4 sm:h-5 sm:w-5"
                  strokeWidth={2}
                />
              </IconBadge>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="sr-only">{t("Daily Check-in")}</span>
                  <h3 className="flex items-center gap-1.5 font-serif text-base font-semibold tracking-tight text-foreground sm:text-lg">
                    <span>🌸</span>
                    <span>{t("Morning Greetings from the Sleeping Chamber of Dreams")}</span>
                  </h3>
                  <span className="text-muted-foreground inline-flex items-center">
                    {collapsed ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronUp className="h-4 w-4" />
                    )}
                  </span>
                </div>
                <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
                  {checkedToday && todayAward !== undefined ? (
                    <span>{`${t("Today")} +${formatQuotaWithCurrency(todayAward)}`}</span>
                  ) : (
                    rewardRule
                  )}
                </p>
              </div>
            </button>
            {checkedToday ? (
              <Button
                disabled
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 rounded-full border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-600 opacity-100 hover:bg-emerald-500/10 dark:text-emerald-400 sm:w-auto"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t("Checked in")}
              </Button>
            ) : (
              <Button
                onClick={() => doCheckin()}
                disabled={checkinLoading || !canCheckin}
                title={
                  rulesAvailable && !canCheckin
                    ? t("Your quota must be below the check-in threshold")
                    : undefined
                }
                size="sm"
                className="w-full shrink-0 sm:w-auto"
              >
                {checkinButtonLabel}
              </Button>
            )}
          </div>
          <div className="text-muted-foreground mt-3 space-y-1 text-xs wrap-break-word sm:text-sm">
            {checkedToday && <p>{rewardRule}</p>}
            {rulesAvailable && (
              <>
                <p>
                  {t(
                    "Balance before check-in must be below {{threshold}}; at or above this value, check-in is unavailable",
                    { threshold: formattedRules[2] },
                  )}
                </p>
              </>
            )}
          </div>
        </div>

        {!collapsed ? (
          <>
            {/* Stats */}
            <div className="grid grid-cols-3 gap-px border-b">
              <div className="bg-card p-3 text-center sm:p-5">
                <div className="text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                  {checkinData?.stats?.total_checkins || 0}
                </div>
                <div className="text-muted-foreground mt-0.5 text-[10px] font-medium sm:mt-1 sm:text-xs">
                  {t("Total check-ins")}
                </div>
              </div>
              <div className="bg-card p-3 text-center sm:p-5">
                <div className="text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                  {formatQuotaWithCurrency(monthlyQuota, { digitsLarge: 0 })}
                </div>
                <div className="text-muted-foreground mt-0.5 text-[10px] font-medium sm:mt-1 sm:text-xs">
                  {t("This month")}
                </div>
              </div>
              <div className="bg-card p-3 text-center sm:p-5">
                <div className="text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                  {formatQuotaWithCurrency(
                    checkinData?.stats?.total_quota || 0,
                    {
                      digitsLarge: 0,
                    },
                  )}
                </div>
                <div className="text-muted-foreground mt-0.5 text-[10px] font-medium sm:mt-1 sm:text-xs">
                  {t("Total earned")}
                </div>
              </div>
            </div>

            {/* Calendar */}
            <div className="p-4 sm:p-6">
              <div className="space-y-3 sm:space-y-4">
                {/* Tram Station Stamp Rally Banner */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-pink-200/80 bg-gradient-to-r from-pink-50/70 via-rose-50/40 to-amber-50/60 px-3.5 py-2 text-xs text-pink-950 dark:border-pink-800/40 dark:from-pink-950/30 dark:via-rose-950/20 dark:to-amber-950/20 dark:text-pink-100">
                  <div className="flex items-center gap-1.5">
                    <span className="select-none text-sm">🌸</span>
                    <span className="font-serif font-semibold tracking-wide">
                      {t("Tram Station Stamp Rally")}
                    </span>
                  </div>
                  <div className="text-muted-foreground flex items-center gap-2 font-mono text-[11px]">
                    <span>
                      {t("Consecutive: {{count}} days", {
                        count: consecutiveStreak,
                      })}
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                      <span>🌸</span>
                      <span>
                        {t("Sakura Stamp")}: {totalStampsThisMonth}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Month navigation */}
                <div className="flex items-center justify-between">
                  <h4 className="font-serif text-xs font-semibold sm:text-sm">
                    {dayjs(currentMonth).format("YYYY-MM")}
                  </h4>
                  <div className="flex items-center gap-0.5 sm:gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 sm:h-8 sm:w-8"
                      onClick={handlePrevMonth}
                    >
                      <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 sm:h-8 sm:w-8"
                      onClick={handleNextMonth}
                    >
                      <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </Button>
                  </div>
                </div>

                {/* Calendar grid */}
                <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
                  {/* Week day headers */}
                  {weekDays.map((day) => (
                    <div
                      key={day}
                      className="text-muted-foreground flex h-7 items-center justify-center text-[10px] font-medium sm:h-8 sm:text-xs"
                    >
                      {day}
                    </div>
                  ))}

                  {/* Calendar days */}
                  {calendarDays.map((dayObj) => {
                    const dateStr = `${dayObj.date.getFullYear()}-${String(
                      dayObj.date.getMonth() + 1,
                    ).padStart(2, "0")}-${String(
                      dayObj.date.getDate(),
                    ).padStart(2, "0")}`;
                    const isToday = dateStr === todayString;
                    const quotaAwarded = checkinRecordsMap[dateStr];
                    const isCheckedIn = quotaAwarded !== undefined;
                    const dayNum = dayObj.date.getDate();
                    const stampRotation = ((dayNum % 7) - 3) * 3;

                    const dayButton = (
                      <Button
                        key={dateStr}
                        variant="ghost"
                        disabled={!dayObj.isCurrentMonth}
                        className={cn(
                          "group relative flex h-9 w-full flex-col items-center justify-center overflow-hidden rounded-lg px-0 text-xs font-medium transition-all sm:h-10 sm:text-sm",
                          !dayObj.isCurrentMonth &&
                            "text-muted-foreground/40 cursor-default",
                          // 今日签到：实心卡戳 (Solid Stamp)
                          isToday &&
                            isCheckedIn &&
                            "bg-gradient-to-br from-rose-500 to-pink-600 text-white font-bold shadow-sm ring-2 ring-rose-400/50 hover:from-rose-500 hover:to-pink-600 hover:text-white dark:from-rose-600 dark:to-pink-700",
                          // 往日签到：边框卡戳 (Border Stamp)
                          !isToday &&
                            isCheckedIn &&
                            "border-2 border-dashed border-rose-400/80 bg-rose-50/40 font-semibold text-rose-900 shadow-2xs hover:bg-rose-100/60 dark:border-rose-400/60 dark:bg-rose-950/25 dark:text-rose-100",
                          // 今日未签到：轻柔强调
                          isToday &&
                            !isCheckedIn &&
                            "border-2 border-dashed border-rose-300/80 bg-pink-50/40 font-semibold text-foreground dark:border-rose-500/40 dark:bg-pink-950/20",
                          // 往日未签到：普通日期
                          !isToday &&
                            !isCheckedIn &&
                            "text-foreground hover:bg-accent",
                        )}
                      >
                        {/* Ticket punch notch on top edge for stamped tickets */}
                        {isCheckedIn && dayObj.isCurrentMonth && (
                          <span
                            className={cn(
                              "absolute -top-1 left-1/2 size-2 -translate-x-1/2 rounded-full border border-dashed",
                              isToday
                                ? "border-white/60 bg-white/20"
                                : "border-rose-300/70 bg-card dark:border-rose-400/40"
                            )}
                            aria-hidden="true"
                          />
                        )}

                        {/* Day number */}
                        <span
                          className={cn(
                            "relative z-10 tabular-nums",
                            isToday && isCheckedIn && "text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)] font-bold",
                            !isToday && isCheckedIn && "font-bold text-rose-950 dark:text-rose-100",
                          )}
                        >
                          {dayNum}
                        </span>

                        {/* 今日签到：实心卡戳印章 */}
                        {isToday && isCheckedIn && dayObj.isCurrentMonth && (
                          <span
                            className="pointer-events-none absolute inset-0 flex items-center justify-center select-none"
                            style={{
                              transform: `rotate(${stampRotation}deg)`,
                            }}
                            aria-hidden="true"
                          >
                            <span className="flex size-7 items-center justify-center rounded-full bg-white/25 text-[15px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform group-hover:scale-110 sm:size-8 sm:text-[17px]">
                              🌸
                            </span>
                          </span>
                        )}

                        {/* 往日签到：边框卡戳印章 */}
                        {!isToday && isCheckedIn && dayObj.isCurrentMonth && (
                          <span
                            className="pointer-events-none absolute inset-0 flex items-center justify-center select-none opacity-80"
                            style={{
                              transform: `rotate(${stampRotation}deg)`,
                            }}
                            aria-hidden="true"
                          >
                            <span className="flex size-7 items-center justify-center rounded-full border border-dashed border-rose-400/80 text-[13px] transition-transform group-hover:scale-110 sm:size-8 sm:text-[15px]">
                              🌸
                            </span>
                          </span>
                        )}
                      </Button>
                    );

                    if (isCheckedIn && dayObj.isCurrentMonth) {
                      return (
                        <Tooltip key={dateStr}>
                          <TooltipTrigger render={dayButton} />
                          <TooltipContent>
                            <div className="space-y-1 font-sans text-xs">
                              <div className="flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                                <span>🌸</span>
                                <span>{t("Station Stamp Collected")}</span>
                              </div>
                              <div className="text-muted-foreground">
                                {t("Kuro's Special Chocolate")}: +
                                {formatQuotaWithCurrency(quotaAwarded)} 🍫
                              </div>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      );
                    }

                    return dayButton;
                  })}
                </div>

                {/* Footer hint */}
                <div className="text-muted-foreground border-t pt-3 text-center text-[11px] sm:pt-4 sm:text-xs">
                  {t("You can only check in once per day")}
                </div>

                <div className="bg-muted/30 text-muted-foreground rounded-lg border p-3 text-xs">
                  <ul className="list-disc space-y-1 pl-5">
                    <li>{rewardRule}</li>
                    <li>
                      {t("Rewards will be added directly to your balance")}
                    </li>
                    <li>{t("Do not repeat check-in; only once per day")}</li>
                  </ul>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </Card>
    </TooltipProvider>
  );
}
