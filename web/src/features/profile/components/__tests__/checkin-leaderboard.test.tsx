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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { formatQuotaWithCurrency } from '@/lib/currency'
import { useAuthStore } from '@/stores/auth-store'

import { getCheckinLeaderboard } from '../../api'
import type { CheckinLeaderboardData } from '../../types'
import { CheckinLeaderboardCard } from '../checkin-leaderboard-card'

vi.mock('../../api', () => ({
  getCheckinLeaderboard: vi.fn(),
}))

let mockLeaderboardData: CheckinLeaderboardData
let client: QueryClient

beforeEach(async () => {
  document.documentElement.setAttribute('data-theme-preset', 'night-sakura')
  await i18next.init({
    ...i18next.options,
    interpolation: { escapeValue: false },
  })
  useAuthStore.setState({
    auth: {
      ...useAuthStore.getState().auth,
      user: {
        id: 1,
        username: 'alice',
        display_name: '爱丽丝',
        role: 1,
        status: 1,
      },
      accessToken: 'token',
      bootstrapState: 'complete',
    },
  })

  mockLeaderboardData = {
    today_date: '2026-10-06',
    user_report: {
      checked_in_today: true,
      today_quota: 44500000,
      today_rank: 3,
      today_total_users: 25,
      beat_percentage: 92,
      fortune_tier: 'great',
      fortune_title: '大吉',
      fortune_text: '仿佛碰到了黑猫的尾巴，空气中弥漫着热巧克力的甜香。',
      consecutive_streak: 7,
      checkin_time: '08:15:30',
      created_at: 1791310000,
    },
    top_lucky: [
      {
        rank: 1,
        user_id: 10,
        username: 'kuro_fan',
        display_name: '克罗厨',
        quota_awarded: 45000000,
        created_at: 1791309000,
        checkin_time: '00:05:12',
      },
      {
        rank: 2,
        user_id: 11,
        username: 'sakura_rider',
        display_name: '樱花旅人',
        quota_awarded: 44500000,
        created_at: 1791309500,
        checkin_time: '01:20:00',
      },
      {
        rank: 3,
        user_id: 1,
        username: 'alice',
        display_name: '爱丽丝',
        quota_awarded: 44500000,
        created_at: 1791310000,
        checkin_time: '08:15:30',
      },
    ],
    early_bird: [
      {
        rank: 1,
        user_id: 20,
        username: 'early_cat',
        display_name: '晨行猫猫',
        quota_awarded: 42000000,
        created_at: 1791300060,
        checkin_time: '00:01:00',
      },
    ],
    stamp_masters: [
      {
        rank: 1,
        user_id: 30,
        username: 'station_master',
        display_name: '站台长',
        streak: 30,
        last_checkin_date: '2026-10-06',
      },
    ],
  }

  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  vi.mocked(getCheckinLeaderboard).mockImplementation(async () => ({
    success: true,
    data: mockLeaderboardData,
  }))
})

afterEach(() => {
  document.documentElement.removeAttribute('data-theme-preset')
  cleanup()
  vi.clearAllMocks()
})

function renderComponent() {
  return render(
    <QueryClientProvider client={client}>
      <CheckinLeaderboardCard />
    </QueryClientProvider>
  )
}

describe('CheckinLeaderboardCard', () => {
  it('renders checked-in personal report with rank, percentage, and Kuro fortune quote', async () => {
    renderComponent()

    // Title
    expect(
      await screen.findByText(/Sleeping Chamber of Dreams|梦之寝所/)
    ).toBeInTheDocument()

    // Fortune title badge
    expect(screen.getByText('大吉')).toBeInTheDocument()

    // Kuro's quote
    expect(
      screen.getByText(/仿佛碰到了黑猫的尾巴，空气中弥漫着热巧克力的甜香。/)
    ).toBeInTheDocument()

    // Quota, rank, percentage
    expect(screen.getByText(formatQuotaWithCurrency(44500000))).toBeInTheDocument()
    expect(screen.getByText(/92%/)).toBeInTheDocument()

    // Streak
    expect(screen.getByText(/7 Days|7 天/)).toBeInTheDocument()
  })

  it('renders unchecked report state when user has not checked in today', async () => {
    mockLeaderboardData.user_report.checked_in_today = false
    mockLeaderboardData.user_report.consecutive_streak = 5
    renderComponent()

    expect(
      await screen.findByText(/Not boarded yet today|今日尚未登车签到/)
    ).toBeInTheDocument()

    expect(
      screen.getByText(/Kuro is waiting|黑猫克罗正在站台备好今天的巧克力/)
    ).toBeInTheDocument()
  })

  it('renders Top Lucky tab list items with ranks and current user indicator', async () => {
    renderComponent()

    expect(await screen.findByText('克罗厨')).toBeInTheDocument()
    expect(screen.getByText('樱花旅人')).toBeInTheDocument()
    expect(screen.getByText('爱丽丝')).toBeInTheDocument()

    // Current user alice has "You" (你) badge
    expect(screen.getByText(/You|你/)).toBeInTheDocument()

    // Formatted quota amount
    expect(
      screen.getByText(`+${formatQuotaWithCurrency(45000000)}`)
    ).toBeInTheDocument()
  })

  it('switches between tabs and displays Early Bird and Stamp Masters', async () => {
    const user = userEvent.setup()
    renderComponent()

    // Click Early Bird tab
    const earlyBirdTab = await screen.findByRole('tab', {
      name: /Early Bird|早班列车榜/,
    })
    await user.click(earlyBirdTab)

    expect(await screen.findByText('晨行猫猫')).toBeInTheDocument()
    expect(screen.getByText('00:01:00')).toBeInTheDocument()
    expect(
      screen.getByText(`+${formatQuotaWithCurrency(42000000)}`)
    ).toBeInTheDocument()

    // Click Stamp Masters tab
    const stampMastersTab = screen.getByRole('tab', {
      name: /Stamp Masters|集章全勤榜/,
    })
    await user.click(stampMastersTab)

    expect(await screen.findByText('站台长')).toBeInTheDocument()
    expect(screen.getByText(/30 Days|30 天/)).toBeInTheDocument()
  })
})
