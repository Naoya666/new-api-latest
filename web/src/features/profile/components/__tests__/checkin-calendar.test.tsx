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
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { getCheckinStatus } from '../../api'
import { CheckinCalendarCard } from '../checkin-calendar-card'

vi.mock('../../api', () => ({
  getCheckinStatus: vi.fn(),
  performCheckin: vi.fn(),
}))

describe('CheckinCalendarCard', () => {
  it('disables check-in when the quota threshold is reached', async () => {
    vi.mocked(getCheckinStatus).mockResolvedValue({
      success: true,
      data: {
        enabled: true,
        quota_threshold: 100,
        timezone: 'Asia/Shanghai',
        current_quota: 100,
        can_checkin: false,
        ineligible_reason: 'CHECKIN_QUOTA_NOT_BELOW_THRESHOLD',
        stats: {
          checked_in_today: false,
          total_checkins: 0,
          total_quota: 0,
          checkin_count: 0,
          records: [],
        },
      },
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <CheckinCalendarCard
          checkinEnabled
          turnstileEnabled={false}
          turnstileSiteKey=''
        />
      </QueryClientProvider>
    )

    expect(
      await screen.findByRole('button', { name: 'Quota threshold reached' })
    ).toBeDisabled()
  })
})
