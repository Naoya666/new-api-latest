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
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { getCheckinStatus, performCheckin } from '../../api'
import type { CheckinStatusResponse } from '../../types'
import { CheckinCalendarCard } from '../checkin-calendar-card'

vi.mock('../../api', () => ({
  getCheckinStatus: vi.fn(),
  performCheckin: vi.fn(),
}))

let data: CheckinStatusResponse
let client: QueryClient
beforeEach(async () => {
  await i18next.init({
    ...i18next.options,
    interpolation: { escapeValue: false },
  })
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  data = {
    enabled: true,
    min_quota: 500000,
    max_quota: 1000000,
    quota_threshold: 5000000,
    timezone: 'Asia/Shanghai',
    current_quota: 0,
    can_checkin: true,
    ineligible_reason: '',
    stats: {
      checked_in_today: false,
      total_checkins: 0,
      total_quota: 0,
      checkin_count: 0,
      records: [],
    },
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  vi.mocked(getCheckinStatus).mockImplementation(async () => ({
    success: true,
    data,
  }))
})
afterEach(async () => {
  await i18next.init({
    ...i18next.options,
    lng: 'en',
    interpolation: { escapeValue: true },
  })
  i18next.removeResourceBundle('zhCN', 'translation')
  cleanup()
  client.clear()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

function renderCard(turnstileEnabled = false) {
  return render(
    <QueryClientProvider client={client}>
      <CheckinCalendarCard
        checkinEnabled
        turnstileEnabled={turnstileEnabled}
        turnstileSiteKey='test-site-key'
      />
    </QueryClientProvider>
  )
}

describe('CheckinCalendarCard', () => {
  it('switches fixed reward and threshold copy to Chinese', async () => {
    data.min_quota = data.max_quota
    i18next.addResourceBundle('zhCN', 'translation', zh.translation)
    renderCard()
    await screen.findByRole('button', { name: 'Check in now' })
    await act(async () => {
      await i18next.changeLanguage('zhCN')
    })
    expect(screen.getAllByText(/每次签到固定获得/)[0]).toBeVisible()
    expect(screen.getByText(/签到前余额必须低于/)).toHaveTextContent(
      '达到或超过'
    )
    expect(screen.queryByText(/随机/)).not.toBeInTheDocument()
  })

  it('retains the security challenge when the server requires Turnstile', async () => {
    vi.mocked(performCheckin).mockResolvedValue({
      success: false,
      message: 'Turnstile verification required',
    })
    renderCard(true)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Check in now' })
    )
    expect(
      await screen.findByRole('dialog', { name: 'Security Check' })
    ).toBeVisible()
    expect(
      screen.getByText('Please complete the security check to continue.')
    ).toBeVisible()
  })

  it('shows a rule placeholder and no check-in action while status is loading', () => {
    vi.mocked(getCheckinStatus).mockReturnValue(new Promise(() => {}))
    renderCard()
    expect(screen.getByRole('status', { name: 'Loading...' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Check in now' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Each check-in .*grants/)).not.toBeInTheDocument()
  })

  it('uses exact quota units when a conversion would round nonzero rewards to zero', async () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...useSystemConfigStore.getState().config.currency,
        quotaPerUnit: 1e12,
      },
    })
    data.min_quota = 1
    data.max_quota = 2
    renderCard()
    const reward = (
      await screen.findAllByText(/Each check-in randomly grants/)
    )[0]
    expect(reward).toHaveTextContent('1 raw quota units')
    expect(reward).toHaveTextContent('2 raw quota units')
  })

  it('uses backend eligibility even when the visible balance is below the threshold', async () => {
    data.can_checkin = false
    renderCard()
    expect(
      await screen.findByRole('button', { name: 'Quota threshold reached' })
    ).toBeDisabled()
  })

  it('shows configured random rewards and the strict threshold even after collapsing', async () => {
    renderCard()
    await screen.findByRole('button', { name: 'Check in now' })
    const reward = /Each check-in randomly grants .* free usage credits/
    expect(screen.getAllByText(reward)[0]).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: /Daily Check-in/ })
    )
    expect(screen.getByText(reward)).toBeVisible()
    expect(
      screen.getByText(/Balance before check-in must be below/)
    ).toHaveTextContent('at or above this value')
    expect(screen.getByText(/One check-in per day/)).toHaveTextContent(
      'Asia/Shanghai'
    )
  })

  it.each([0, 500000])(
    'shows a fixed reward of %s without random wording',
    async (quota) => {
      data.min_quota = data.max_quota = quota
      renderCard()
      await screen.findByRole('button', { name: 'Check in now' })
      expect(
        screen.getAllByText(/Each check-in grants a fixed/)[0]
      ).toBeVisible()
      expect(screen.queryByText(/random/i)).not.toBeInTheDocument()
    }
  )

  it('distinguishes small and adjacent rewards using enough precision', async () => {
    data.min_quota = 1
    data.max_quota = 2
    renderCard()
    const reward = (
      await screen.findAllByText(/Each check-in randomly grants/)
    )[0]
    expect(reward).toHaveTextContent('$0.000002')
    expect(reward).toHaveTextContent('$0.000004')
  })

  it.each([5000000, 5000001])(
    'disables check-in at balance %s while retaining rules',
    async (quota) => {
      data.current_quota = quota
      data.can_checkin = false
      data.ineligible_reason = 'CHECKIN_QUOTA_NOT_BELOW_THRESHOLD'
      renderCard()
      expect(
        await screen.findByRole('button', { name: 'Quota threshold reached' })
      ).toBeDisabled()
      expect(
        screen.getByText(/Balance before check-in must be below/)
      ).toBeVisible()
    }
  )

  it.each(['failure', 'missing', 'negative', 'reversed', 'invalid timezone'])(
    'blocks check-in when rules are %s',
    async (mode) => {
      if (mode === 'failure') {
        vi.mocked(getCheckinStatus).mockRejectedValue(new Error('Unavailable'))
      }
      if (mode === 'missing') Reflect.deleteProperty(data, 'min_quota')
      if (mode === 'negative') data.min_quota = -1
      if (mode === 'reversed') data.min_quota = data.max_quota + 1
      if (mode === 'invalid timezone') data.timezone = ''
      renderCard()
      expect(
        (
          await screen.findAllByText(
            'Check-in rules are temporarily unavailable'
          )
        )[0]
      ).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Check in now' })
      ).toBeDisabled()
      expect(
        screen.queryByText(/Each check-in .* grants/)
      ).not.toBeInTheDocument()
    }
  )

  it('keeps the actual reward and rules visible when already checked in', async () => {
    data.stats.checked_in_today = true
    data.can_checkin = false
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: data.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    data.stats.records = [{ checkin_date: date, quota_awarded: 1500000 }]
    renderCard()
    expect(
      await screen.findByRole('button', { name: 'Checked in' })
    ).toBeDisabled()
    expect(screen.getByText('Today +$3')).toBeVisible()
    expect(screen.getByText(/Each check-in randomly grants/)).toBeVisible()
  })

  it('invalidates all check-in queries after receiving a reward', async () => {
    client.setQueryData(['checkin-status', 'previous-month'], data)
    vi.mocked(performCheckin).mockImplementation(async () => {
      data = {
        ...data,
        stats: { ...data.stats, checked_in_today: true, total_checkins: 1 },
      }
      return { success: true, data: { quota_awarded: 500000 } }
    })
    renderCard()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Check in now' })
    )
    await screen.findByRole('button', { name: 'Checked in' })
    expect(
      client.getQueryState(['checkin-status', 'previous-month'])?.isInvalidated
    ).toBe(true)
  })

  it('updates reward units when the configured currency changes', async () => {
    renderCard()
    await screen.findByRole('button', { name: 'Check in now' })
    act(() =>
      useSystemConfigStore.getState().setConfig({
        currency: {
          ...useSystemConfigStore.getState().config.currency,
          quotaDisplayType: 'CNY',
          usdExchangeRate: 7,
        },
      })
    )
    await waitFor(() =>
      expect(
        screen.getAllByText(/Each check-in randomly grants/)[0]
      ).toHaveTextContent(formatQuotaWithCurrency(data.min_quota))
    )
  })
})
