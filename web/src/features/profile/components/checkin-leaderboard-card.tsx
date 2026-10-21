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
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, Clock, RotateCw, Sparkles, Trophy } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getUserAvatarFallback, getUserAvatarStyle } from '@/lib/avatar'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { createServerError } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getCheckinLeaderboard } from '../api'
import type { CheckinLeaderboardItem, StampMasterItem } from '../types'
import { FeedKuroButton } from './feed-kuro-button'

const KURO_AVATAR_URL =
  'https://cloudflare-imgbed-cly.pages.dev/file/src/1791310172923_CHR_クロ_基_魔法少女.webp'
const THINKING_GIRL_URL =
  'https://cloudflare-imgbed-cly.pages.dev/file/src/1791310099589_透明背景的金发绿眸思考少女.webp'

export function CheckinLeaderboardCard(props: { onQuotaCleared?: () => void }) {
  const { t } = useTranslation()
  const currentUserId = useAuthStore((s) => s.auth.user?.id)
  const [activeTab, setActiveTab] = useState<'lucky' | 'early' | 'stamp'>(
    'lucky'
  )

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['checkin-leaderboard'],
    queryFn: async () => {
      const res = await getCheckinLeaderboard()
      if (res.success && res.data) {
        return res.data
      }
      throw createServerError(res, t('Failed to fetch checkin leaderboard'))
    },
    staleTime: 30000,
  })

  if (isLoading) {
    return (
      <Card data-card-hover='false' className='gap-0 overflow-hidden py-0'>
        <div className='p-6' role='status' aria-label={t('Loading...')}>
          <div className='flex items-center justify-between'>
            <div className='flex items-center gap-3'>
              <Skeleton className='h-10 w-10 rounded-xl' />
              <div className='space-y-2'>
                <Skeleton className='h-5 w-48' />
                <Skeleton className='h-3 w-64' />
              </div>
            </div>
            <Skeleton className='h-8 w-24 rounded-md' />
          </div>
          <Skeleton className='mt-6 h-36 w-full rounded-xl' />
          <Skeleton className='mt-6 h-10 w-full rounded-lg' />
          <Skeleton className='mt-4 h-48 w-full rounded-lg' />
        </div>
      </Card>
    )
  }

  if (isError || !data) {
    return null
  }

  const report = data.user_report
  const topLucky = data.top_lucky || []
  const earlyBird = data.early_bird || []
  const stampMasters = data.stamp_masters || []

  // Fortune visual details
  const getFortuneBadge = (tier?: string, title?: string) => {
    if (tier === 'great') {
      return (
        <span className='inline-flex items-center gap-1 rounded-full border border-amber-400/80 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700 shadow-2xs dark:border-amber-400/50 dark:bg-amber-500/20 dark:text-amber-300'>
          <Sparkles className='size-3 shrink-0 text-amber-500' />
          {title || t('Great Blessing')}
        </span>
      )
    }
    if (tier === 'medium') {
      return (
        <span className='inline-flex items-center gap-1 rounded-full border border-rose-400/80 bg-rose-500/15 px-2.5 py-0.5 text-xs font-bold text-rose-700 shadow-2xs dark:border-rose-400/50 dark:bg-rose-500/20 dark:text-pink-300'>
          <span className='text-xs'>🌸</span>
          {title || t('Medium Blessing')}
        </span>
      )
    }
    return (
      <span className='inline-flex items-center gap-1 rounded-full border border-purple-400/80 bg-purple-500/15 px-2.5 py-0.5 text-xs font-bold text-purple-700 shadow-2xs dark:border-purple-400/50 dark:bg-purple-500/20 dark:text-purple-300'>
        <span className='text-xs'>🍵</span>
        {title || t('Small Blessing')}
      </span>
    )
  }

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span
          className='flex size-6 shrink-0 items-center justify-center rounded-full border border-amber-400/90 bg-gradient-to-b from-amber-200 to-amber-300 text-xs font-bold text-amber-950 shadow-2xs ring-1 ring-amber-400/30 select-none dark:from-amber-400 dark:to-amber-600 dark:text-amber-950'
          title={t('1st Place')}
        >
          1
        </span>
      )
    }
    if (rank === 2) {
      return (
        <span
          className='flex size-6 shrink-0 items-center justify-center rounded-full border border-slate-300/90 bg-gradient-to-b from-slate-100 to-slate-200 text-xs font-bold text-slate-800 shadow-2xs ring-1 ring-slate-300/30 select-none dark:from-slate-300 dark:to-slate-400 dark:text-slate-900'
          title={t('2nd Place')}
        >
          2
        </span>
      )
    }
    if (rank === 3) {
      return (
        <span
          className='flex size-6 shrink-0 items-center justify-center rounded-full border border-rose-300/90 bg-gradient-to-b from-rose-100 to-rose-200 text-xs font-bold text-rose-900 shadow-2xs ring-1 ring-rose-300/30 select-none dark:from-rose-300 dark:to-rose-400 dark:text-rose-950'
          title={t('3rd Place')}
        >
          3
        </span>
      )
    }
    return (
      <span className='border-border/60 bg-muted/40 text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium select-none'>
        {rank}
      </span>
    )
  }

  return (
    <Card
      data-card-hover='false'
      className='relative gap-0 overflow-hidden border-pink-200/60 py-0 shadow-xs dark:border-pink-400/20'
    >
      {/* Punched ticket notches on sides */}
      <div
        className='bg-background absolute top-1/2 -left-2.5 size-5 -translate-y-1/2 rounded-full border-r border-dashed border-pink-300/60 dark:border-pink-400/30'
        aria-hidden='true'
      />
      <div
        className='bg-background absolute top-1/2 -right-2.5 size-5 -translate-y-1/2 rounded-full border-l border-dashed border-pink-300/60 dark:border-pink-400/30'
        aria-hidden='true'
      />

      {/* Card Header */}
      <div className='border-b p-4 sm:p-6'>
        <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4'>
          <div className='flex min-w-0 flex-1 items-start gap-3'>
            <IconBadge
              tone='neutral'
              size='lg'
              className='border-pink-200/60 bg-pink-50/60 text-pink-700 sm:size-11 dark:border-pink-900/60 dark:bg-pink-950/40 dark:text-pink-300'
            >
              <Trophy className='h-4 w-4 sm:h-5 sm:w-5' strokeWidth={2} />
            </IconBadge>
            <div className='min-w-0 flex-1'>
              <div className='flex flex-wrap items-center gap-2'>
                <h3 className='text-foreground flex items-center gap-1.5 font-serif text-base font-semibold tracking-tight sm:text-lg'>
                  <span>🌸</span>
                  <span>
                    {t(
                      'Sleeping Chamber of Dreams · Today Luck and Platform Leaderboard'
                    )}
                  </span>
                </h3>
                {data.today_date && (
                  <Badge
                    variant='outline'
                    className='border-pink-300/60 bg-pink-50/50 font-mono text-[10px] text-pink-800 dark:border-pink-800/40 dark:bg-pink-950/30 dark:text-pink-200'
                  >
                    {data.today_date}
                  </Badge>
                )}
              </div>
              <p className='text-muted-foreground mt-1 text-xs sm:text-sm'>
                {t(
                  'Explore today lucky travelers, early train check-ins, and stamp rally masters.'
                )}
              </p>
            </div>
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <FeedKuroButton onSuccess={props.onQuotaCleared} />
            <Button
              variant='outline'
              size='sm'
              onClick={() => refetch()}
              disabled={isFetching}
              className='h-8 gap-1.5 self-start rounded-full border-pink-200/70 text-xs sm:self-center dark:border-pink-800/60'
              title={t('Refresh leaderboard')}
            >
              <RotateCw
                className={cn('size-3.5', isFetching && 'animate-spin')}
              />
              <span>{t('Refresh')}</span>
            </Button>
          </div>
        </div>

        {/* 1. 个人专属今日战报 (Highlight Card) */}
        <div className='mt-4 sm:mt-5'>
          <div className='relative overflow-hidden rounded-xl border border-pink-200/80 bg-gradient-to-br from-pink-50/80 via-rose-50/40 to-amber-50/60 p-4 shadow-2xs sm:p-5 dark:border-pink-800/50 dark:from-pink-950/40 dark:via-rose-950/20 dark:to-amber-950/20'>
            {/* Background subtle cherry blossom ornament */}
            <div
              className='pointer-events-none absolute -right-6 -bottom-6 text-7xl opacity-10 select-none dark:opacity-5'
              aria-hidden='true'
            >
              🌸
            </div>

            {report?.checked_in_today ? (
              <div className='space-y-3.5'>
                {/* Header row: title and fortune badge */}
                <div className='flex flex-wrap items-center justify-between gap-2 border-b border-pink-200/50 pb-2.5 dark:border-pink-800/40'>
                  <div className='flex items-center gap-2'>
                    <span className='text-sm select-none'>✨</span>
                    <span className='font-serif text-sm font-bold tracking-wide text-pink-950 dark:text-pink-100'>
                      {t('Personal Today Battle Report')}
                    </span>
                  </div>
                  <div className='flex items-center gap-2'>
                    {getFortuneBadge(report.fortune_tier, report.fortune_title)}
                    <Badge
                      variant='outline'
                      className='border-pink-300/70 bg-white/60 font-mono text-xs text-pink-900 dark:border-pink-700/50 dark:bg-pink-950/40 dark:text-pink-100'
                    >
                      {t('Rank {{rank}} / {{total}}', {
                        rank: report.today_rank,
                        total: report.today_total_users,
                      })}
                    </Badge>
                  </div>
                </div>

                {/* Main Hero Quote: Today Quota, Rank, and Beat Rate */}
                <div className='text-foreground text-sm leading-relaxed sm:text-base'>
                  <span>{t('Obtained today')} </span>
                  <span className='font-mono font-bold text-amber-700 dark:text-amber-400'>
                    {formatQuotaWithCurrency(report.today_quota)}
                  </span>
                  <span>
                    {t(
                      ', ranking #{{rank}} among travelers who boarded today (defeated {{percentage}}% of travelers)!',
                      {
                        rank: report.today_rank,
                        percentage: report.beat_percentage,
                      }
                    )}
                  </span>
                </div>

                {/* Kuro's Fortune Dialogue Box */}
                <div className='backdrop-blur-2xs dark:bg-card/75 flex items-start gap-3 rounded-lg border border-pink-200/70 bg-white/75 p-3 shadow-2xs dark:border-pink-900/50'>
                  <img
                    src={KURO_AVATAR_URL}
                    alt='Kuro'
                    loading='lazy'
                    className='size-12 shrink-0 rounded-full border-2 border-pink-300/80 object-cover object-top shadow-2xs ring-2 ring-pink-100 dark:border-pink-700/80 dark:ring-pink-950'
                  />
                  <div className='min-w-0 flex-1 space-y-1'>
                    <div className='flex items-center gap-1 text-xs font-semibold text-pink-700 dark:text-pink-300'>
                      <span>🐾</span>
                      <span>{t("Kuro's Daily Fortune Quote")}</span>
                    </div>
                    <blockquote className='text-foreground/90 text-xs leading-relaxed italic sm:text-sm'>
                      “{report.fortune_text}”
                    </blockquote>
                  </div>
                </div>

                {/* Meta stats bar */}
                <div className='text-muted-foreground flex flex-wrap items-center gap-3 pt-0.5 text-xs'>
                  {report.checkin_time && (
                    <span className='inline-flex items-center gap-1'>
                      <Clock className='size-3 text-pink-500' />
                      <span>
                        {t('Boarded at {{time}}', {
                          time: report.checkin_time,
                        })}
                      </span>
                    </span>
                  )}
                  {report.consecutive_streak > 0 && (
                    <span className='inline-flex items-center gap-1 font-medium text-pink-700 dark:text-pink-300'>
                      <span>🌸</span>
                      <span>
                        {t('{{days}} Days Consecutive Check-in', {
                          days: report.consecutive_streak,
                        })}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            ) : (
              /* Unchecked State */
              <div className='flex items-start gap-3.5 sm:items-center'>
                <img
                  src={KURO_AVATAR_URL}
                  alt='Kuro'
                  loading='lazy'
                  className='size-14 shrink-0 rounded-full border-2 border-pink-300/80 object-cover object-top shadow-2xs ring-2 ring-pink-100 dark:border-pink-700/80 dark:ring-pink-950'
                />
                <div className='min-w-0 flex-1 space-y-1.5'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-serif text-sm font-bold text-pink-950 dark:text-pink-100'>
                      {t('Not boarded yet today')}
                    </span>
                    <Badge
                      variant='outline'
                      className='border-pink-300/70 bg-white/60 text-xs text-pink-800 dark:border-pink-800/50 dark:bg-pink-950/40 dark:text-pink-200'
                    >
                      {t('Waiting for Passenger')}
                    </Badge>
                  </div>
                  <p className='text-muted-foreground text-xs leading-relaxed sm:text-sm'>
                    {t(
                      'The station is quiet in the morning mist. Kuro is waiting at the platform with hot chocolates! Check in on the right card to claim your fortune and battle report.'
                    )}
                  </p>
                  {report?.consecutive_streak ? (
                    <p className='text-xs font-medium text-pink-700 dark:text-pink-300'>
                      🌸{' '}
                      {t(
                        'You have maintained {{days}} consecutive days! Remember to check in today.',
                        { days: report.consecutive_streak }
                      )}
                    </p>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. 多维度榜单切换 (Tabs) */}
      <div className='p-4 sm:p-6'>
        <Tabs
          value={activeTab}
          onValueChange={(val) =>
            setActiveTab(val as 'lucky' | 'early' | 'stamp')
          }
          className='w-full'
        >
          <TabsList className='grid w-full grid-cols-3 border border-pink-200/50 bg-pink-50/40 p-1 dark:border-pink-900/40 dark:bg-pink-950/20'>
            <TabsTrigger
              value='lucky'
              className='data-active:bg-background gap-1.5 text-xs font-medium data-active:border-pink-200 data-active:text-pink-900 data-active:shadow-xs dark:data-active:border-pink-800 dark:data-active:text-pink-100'
            >
              <Sparkles className='size-3.5 text-amber-500' />
              <span className='truncate'>{t('Top Lucky')}</span>
            </TabsTrigger>
            <TabsTrigger
              value='early'
              className='data-active:bg-background gap-1.5 text-xs font-medium data-active:border-pink-200 data-active:text-pink-900 data-active:shadow-xs dark:data-active:border-pink-800 dark:data-active:text-pink-100'
            >
              <Clock className='size-3.5 text-sky-500' />
              <span className='truncate'>{t('Early Bird')}</span>
            </TabsTrigger>
            <TabsTrigger
              value='stamp'
              className='data-active:bg-background gap-1.5 text-xs font-medium data-active:border-pink-200 data-active:text-pink-900 data-active:shadow-xs dark:data-active:border-pink-800 dark:data-active:text-pink-100'
            >
              <CalendarCheck className='size-3.5 text-rose-500' />
              <span className='truncate'>{t('Stamp Masters')}</span>
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: 欧气榜 (Top Lucky) */}
          <TabsContent
            value='lucky'
            className='mt-4 focus-visible:outline-none'
          >
            <div className='space-y-1.5'>
              <div className='text-muted-foreground flex items-center justify-between px-3 py-1.5 text-[11px] font-medium'>
                <span>{t('Traveler')}</span>
                <span>{t('Lucky Quota / Time')}</span>
              </div>
              {topLucky.length > 0 ? (
                <div className='divide-border/40 bg-card/60 dark:divide-border/20 divide-y rounded-lg border border-pink-100/70 dark:border-pink-950/40'>
                  {topLucky.map((item: CheckinLeaderboardItem) => {
                    const isMe = item.user_id === currentUserId
                    const displayName =
                      item.display_name || item.username || t('Traveler')
                    const avatarStyle = getUserAvatarStyle(displayName)
                    const avatarFallback = getUserAvatarFallback(displayName)

                    return (
                      <div
                        key={item.user_id}
                        className={cn(
                          'flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors sm:px-4',
                          isMe
                            ? 'bg-pink-50/70 dark:bg-pink-950/30'
                            : 'hover:bg-muted/30'
                        )}
                      >
                        <div className='flex min-w-0 items-center gap-3'>
                          {renderRankBadge(item.rank)}
                          <Avatar className='ring-border/50 size-7 shrink-0 rounded-lg ring-1'>
                            <AvatarFallback
                              style={avatarStyle}
                              className='text-xs font-bold'
                            >
                              {avatarFallback}
                            </AvatarFallback>
                          </Avatar>
                          <div className='min-w-0 flex-1 truncate'>
                            <div className='flex items-center gap-1.5'>
                              <span
                                className={cn(
                                  'truncate text-xs font-medium sm:text-sm',
                                  isMe
                                    ? 'font-bold text-pink-700 dark:text-pink-300'
                                    : 'text-foreground'
                                )}
                              >
                                {displayName}
                              </span>
                              {isMe && (
                                <Badge
                                  variant='secondary'
                                  className='h-4 px-1 text-[9px] font-bold text-pink-700 dark:text-pink-300'
                                >
                                  {t('You')}
                                </Badge>
                              )}
                            </div>
                            {item.username &&
                              item.username !== item.display_name && (
                                <div className='text-muted-foreground truncate font-mono text-[10px]'>
                                  @{item.username}
                                </div>
                              )}
                          </div>
                        </div>

                        <div className='flex shrink-0 flex-col items-end'>
                          <span className='font-mono text-xs font-bold text-amber-700 sm:text-sm dark:text-amber-400'>
                            +{formatQuotaWithCurrency(item.quota_awarded)}
                          </span>
                          <span className='text-muted-foreground font-mono text-[10px]'>
                            {item.checkin_time}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <EmptyStationState
                  message={t(
                    'No one has checked in yet today. Be the first lucky traveler!'
                  )}
                />
              )}
            </div>
          </TabsContent>

          {/* Tab 2: 早班列车榜 (Early Bird) */}
          <TabsContent
            value='early'
            className='mt-4 focus-visible:outline-none'
          >
            <div className='space-y-1.5'>
              <div className='text-muted-foreground flex items-center justify-between px-3 py-1.5 text-[11px] font-medium'>
                <span>{t('Traveler')}</span>
                <span>{t('Boarding Time / Quota')}</span>
              </div>
              {earlyBird.length > 0 ? (
                <div className='divide-border/40 bg-card/60 dark:divide-border/20 divide-y rounded-lg border border-pink-100/70 dark:border-pink-950/40'>
                  {earlyBird.map((item: CheckinLeaderboardItem) => {
                    const isMe = item.user_id === currentUserId
                    const displayName =
                      item.display_name || item.username || t('Traveler')
                    const avatarStyle = getUserAvatarStyle(displayName)
                    const avatarFallback = getUserAvatarFallback(displayName)

                    return (
                      <div
                        key={item.user_id}
                        className={cn(
                          'flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors sm:px-4',
                          isMe
                            ? 'bg-pink-50/70 dark:bg-pink-950/30'
                            : 'hover:bg-muted/30'
                        )}
                      >
                        <div className='flex min-w-0 items-center gap-3'>
                          {renderRankBadge(item.rank)}
                          <Avatar className='ring-border/50 size-7 shrink-0 rounded-lg ring-1'>
                            <AvatarFallback
                              style={avatarStyle}
                              className='text-xs font-bold'
                            >
                              {avatarFallback}
                            </AvatarFallback>
                          </Avatar>
                          <div className='min-w-0 flex-1 truncate'>
                            <div className='flex items-center gap-1.5'>
                              <span
                                className={cn(
                                  'truncate text-xs font-medium sm:text-sm',
                                  isMe
                                    ? 'font-bold text-pink-700 dark:text-pink-300'
                                    : 'text-foreground'
                                )}
                              >
                                {displayName}
                              </span>
                              {isMe && (
                                <Badge
                                  variant='secondary'
                                  className='h-4 px-1 text-[9px] font-bold text-pink-700 dark:text-pink-300'
                                >
                                  {t('You')}
                                </Badge>
                              )}
                            </div>
                            {item.username &&
                              item.username !== item.display_name && (
                                <div className='text-muted-foreground truncate font-mono text-[10px]'>
                                  @{item.username}
                                </div>
                              )}
                          </div>
                        </div>

                        <div className='flex shrink-0 flex-col items-end'>
                          <span className='font-mono text-xs font-bold text-sky-700 sm:text-sm dark:text-sky-300'>
                            {item.checkin_time}
                          </span>
                          <span className='text-muted-foreground font-mono text-[10px]'>
                            +{formatQuotaWithCurrency(item.quota_awarded)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <EmptyStationState
                  message={t(
                    'The morning train has not departed yet today. Be the first early bird!'
                  )}
                />
              )}
            </div>
          </TabsContent>

          {/* Tab 3: 集章全勤榜 (Stamp Masters) */}
          <TabsContent
            value='stamp'
            className='mt-4 focus-visible:outline-none'
          >
            <div className='space-y-1.5'>
              <div className='text-muted-foreground flex items-center justify-between px-3 py-1.5 text-[11px] font-medium'>
                <span>{t('Traveler')}</span>
                <span>{t('Consecutive Streak / Last Stamp')}</span>
              </div>
              {stampMasters.length > 0 ? (
                <div className='divide-border/40 bg-card/60 dark:divide-border/20 divide-y rounded-lg border border-pink-100/70 dark:border-pink-950/40'>
                  {stampMasters.map((item: StampMasterItem) => {
                    const isMe = item.user_id === currentUserId
                    const displayName =
                      item.display_name || item.username || t('Traveler')
                    const avatarStyle = getUserAvatarStyle(displayName)
                    const avatarFallback = getUserAvatarFallback(displayName)

                    return (
                      <div
                        key={item.user_id}
                        className={cn(
                          'flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors sm:px-4',
                          isMe
                            ? 'bg-pink-50/70 dark:bg-pink-950/30'
                            : 'hover:bg-muted/30'
                        )}
                      >
                        <div className='flex min-w-0 items-center gap-3'>
                          {renderRankBadge(item.rank)}
                          <Avatar className='ring-border/50 size-7 shrink-0 rounded-lg ring-1'>
                            <AvatarFallback
                              style={avatarStyle}
                              className='text-xs font-bold'
                            >
                              {avatarFallback}
                            </AvatarFallback>
                          </Avatar>
                          <div className='min-w-0 flex-1 truncate'>
                            <div className='flex items-center gap-1.5'>
                              <span
                                className={cn(
                                  'truncate text-xs font-medium sm:text-sm',
                                  isMe
                                    ? 'font-bold text-pink-700 dark:text-pink-300'
                                    : 'text-foreground'
                                )}
                              >
                                {displayName}
                              </span>
                              {isMe && (
                                <Badge
                                  variant='secondary'
                                  className='h-4 px-1 text-[9px] font-bold text-pink-700 dark:text-pink-300'
                                >
                                  {t('You')}
                                </Badge>
                              )}
                            </div>
                            {item.username &&
                              item.username !== item.display_name && (
                                <div className='text-muted-foreground truncate font-mono text-[10px]'>
                                  @{item.username}
                                </div>
                              )}
                          </div>
                        </div>

                        <div className='flex shrink-0 flex-col items-end'>
                          <span className='inline-flex items-center gap-1 font-mono text-xs font-bold text-rose-700 sm:text-sm dark:text-pink-300'>
                            <span>🌸</span>
                            <span>
                              {t('{{days}} Days', { days: item.streak })}
                            </span>
                          </span>
                          <span className='text-muted-foreground font-mono text-[10px]'>
                            {item.last_checkin_date}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <EmptyStationState
                  message={t(
                    'No active streak records yet. Keep checking in daily!'
                  )}
                />
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </Card>
  )
}

function EmptyStationState({ message }: { message: string }) {
  const { t } = useTranslation()

  return (
    <div className='flex flex-col items-center justify-center rounded-lg border border-dashed border-pink-200/80 bg-pink-50/20 px-6 py-8 text-center dark:border-pink-900/40 dark:bg-pink-950/10'>
      <img
        src={THINKING_GIRL_URL}
        alt={t('Platform in thought')}
        loading='lazy'
        className='size-24 object-contain opacity-85 transition-opacity hover:opacity-100 sm:size-28'
      />
      <p className='text-muted-foreground mt-3 max-w-sm text-xs leading-relaxed sm:text-sm'>
        {message}
      </p>
    </div>
  )
}
