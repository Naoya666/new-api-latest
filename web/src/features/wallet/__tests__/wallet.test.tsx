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
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { Wallet } from '..'

const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})
afterEach(() => {
  cleanup()
  client.clear()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

it('retains wallet statistics and redemption without referral UI or affiliate requests', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    switch (url) {
      case '/api/status':
        return { data: { success: true, data: {} } }
      case '/api/user/self':
        return {
          data: {
            success: true,
            data: {
              quota: 1000000,
              used_quota: 500000,
              request_count: 7,
              aff_quota: 500000,
              aff_count: 2,
            },
          },
        }
      case '/api/user/topup/info':
        return {
          data: {
            success: true,
            data: {
              min_topup: 1,
              amount_options: [],
              pay_methods: [],
              discount: {},
            },
          },
        }
      case '/api/subscription/plans':
        return { data: { success: true, data: [] } }
      case '/api/subscription/self':
        return {
          data: {
            success: true,
            data: { subscriptions: [], all_subscriptions: [] },
          },
        }
      case '/api/user/aff':
        return { data: { success: true, data: 'invite-code' } }
      default:
        throw new Error(`Unexpected wallet request: ${url}`)
    }
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: '1' },
  })
  render(
    <QueryClientProvider client={client}>
      <Wallet />
    </QueryClientProvider>
  )
  expect(await screen.findByText('Current Balance')).toBeVisible()
  expect(screen.getByText('Total Usage')).toBeVisible()
  expect(screen.getByText('API Requests')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Redeem' })).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Have a Code?' })).toBeVisible()
  await waitFor(() =>
    expect(get.mock.calls.some(([url]) => url === '/api/user/topup/info')).toBe(
      true
    )
  )
  expect(screen.queryByText('Referral Program')).not.toBeInTheDocument()
  expect(screen.queryByText('invite-code')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: /Transfer/ })
  ).not.toBeInTheDocument()
  expect(get.mock.calls.some(([url]) => url === '/api/user/aff')).toBe(false)
})
