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
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { BrowserReviewDialog } from '../components/browser-review-dialog'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@/lib/api', () => ({ api: { get: vi.fn() } }))

afterEach(cleanup)

function renderReview() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <BrowserReviewDialog />
    </QueryClientProvider>
  )
  return userEvent.setup()
}

describe('browser review', () => {
  it('opens browser associations and shows the selected browser evidence', async () => {
    const ref = 'a'.repeat(64)
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            total: 1,
            items: [
              {
                browser_ref: ref,
                related_count: 2,
                event_count: 3,
                first_seen: 100,
                last_seen: 200,
              },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            total: 1,
            items: [
              {
                id: 1,
                browser_ref: ref,
                user_id: 12,
                created_at: 200,
                action: 'token_create',
                token_id: 42,
                returned: true,
                ip: '192.0.2.1',
                user_agent: 'ReviewClient/1',
              },
            ],
          },
        },
      })
    const user = renderReview()
    expect(api.get).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cookie review' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(
      await within(dialog).findByRole('button', { name: 'View evidence' })
    )
    expect(
      await within(dialog).findByText('ReviewClient/1')
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Create API key')).toBeInTheDocument()
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith('/api/risk/browser-review', {
        params: {
          direction: 'browser',
          browser_ref: ref,
          page: 1,
          page_size: 20,
        },
      })
    )
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
  })

  it('switches to account associations and explains an empty result', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        success: true,
        data: { total: 0, items: [], collection_enabled: false },
      },
    })
    const user = renderReview()
    await user.click(screen.getByRole('button', { name: 'Cookie review' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Multiple browsers per account',
      })
    )
    expect(
      await screen.findByText('No browser associations found')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Cookie collection is disabled. Historical records remain available within the retention period.'
      )
    ).toBeInTheDocument()
    expect(api.get).toHaveBeenLastCalledWith('/api/risk/browser-review', {
      params: { direction: 'user', page: 1, page_size: 20 },
    })
  })

  it('shows repeated cookie issuance separately from confirmed browser counts', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        success: true,
        data: {
          total: 1,
          items: [
            {
              user_id: 12,
              related_count: 0,
              cookie_issuance_count: 3,
              event_count: 3,
              first_seen: 100,
              last_seen: 200,
            },
          ],
        },
      },
    })
    const user = renderReview()
    await user.click(screen.getByRole('button', { name: 'Cookie review' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Multiple browsers per account',
      })
    )
    expect(await screen.findByText('New cookie issuances')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Lists accounts with at least two confirmed browser identifiers or three new cookie issuances in 30 days. New issuances can also result from cookie blocking or expiry.'
      )
    ).toBeInTheDocument()
    await user.click(
      await screen.findByRole('button', { name: 'View evidence' })
    )
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith('/api/risk/browser-review', {
        params: { direction: 'user', user_id: 12, page: 1, page_size: 20 },
      })
    )
  })

  it('shows an error when the evidence request fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('Unavailable'))
    const user = renderReview()
    await user.click(screen.getByRole('button', { name: 'Cookie review' }))
    expect(
      await screen.findByText('Failed to load browser review')
    ).toBeInTheDocument()
  })
})
