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
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SuspiciousUsers } from '..'
import { SuspiciousUserCard } from '../components/suspicious-user-card'
import type { SuspiciousUser } from '../types'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn() } }))

const clients: QueryClient[] = []
afterEach(() => {
  for (const client of clients) client.clear()
  clients.length = 0
})

function activity(overrides: Partial<SuspiciousUser> = {}): SuspiciousUser {
  return {
    user_id: 149,
    username: 'activity-user',
    user_status: 1,
    user_group: 'default',
    severity: 'medium',
    score: 50,
    related_ips: [],
    token_count: 0,
    first_created_at: 0,
    last_created_at: 0,
    request_count: 4,
    ip_request_count: 3,
    ip_count: 3,
    shared_ip_count: 0,
    peak_ips: 3,
    peak_requests: 4,
    rpm_rejects: 1,
    average_seconds: 2.5,
    successful_requests: 3,
    first_request_at: 1700000000,
    last_request_at: 1700000030,
    dimensions: [
      { key: 'peak_ips', value: 3, threshold: 3, points: 25 },
      { key: 'rpm_rejects', value: 1, threshold: 1, points: 25 },
    ],
    request_ips: [
      { ip: '8.8.8.8', masked_ip: '8.8.8.*', requests: 2, users: 1 },
    ],
    shared_ips: [],
    request_tokens: [{ id: 7, name: 'api-key-name', requests: 3 }],
    request_token_count: 1,
    ...overrides,
  }
}

async function renderRisk(user?: SuspiciousUser) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  const root = createRootRoute()
  const parent = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
  })
  const page = createRoute({
    getParentRoute: () => parent,
    path: '/suspicious-users/',
    component: () =>
      user ? <SuspiciousUserCard user={user} /> : <SuspiciousUsers />,
  })
  const router = createRouter({
    routeTree: root.addChildren([parent.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ['/suspicious-users/'] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return userEvent.setup()
}

function response(items: SuspiciousUser[], extra = {}) {
  return {
    data: {
      success: true,
      data: {
        items,
        total: items.length,
        page: 1,
        page_size: 20,
        cycle: '2026-11-05',
        start_timestamp: 1700000000,
        end_timestamp: 1700086399,
        cycle_start: 1700000000,
        cycle_end: 1700086400,
        collection_enabled: true,
        periodic_expiration_enabled: true,
        partial: false,
        log_limit: 100000,
        ...extra,
      },
    },
  }
}

describe('risk evidence cards', () => {
  it('displays STUN evidence separately from creation IP evidence with its source and family', async () => {
    const evidence = {
      masked_ip: '',
      ip: '8.8.8.8',
      distinct_user_count: 2,
      user_token_count: 1,
      total_token_count: 2,
      first_created_at: 1700000000,
      last_created_at: 1700000030,
    }
    const user = await renderRisk(
      activity({
        related_ips: [evidence],
        stun_ips: [{ ...evidence, ip: '2001:4860::1234', family: 'ipv6' }],
        dimensions: [
          { key: 'stun_ipv6_users', value: 2, threshold: 2, points: 20 },
        ],
      })
    )
    await user.click(
      await screen.findByRole('button', { name: 'View risk evidence' })
    )
    const creation = screen
      .getByRole('heading', { name: /Related creation IPs/ })
      .closest('section')
    const stun = screen
      .getByRole('heading', { name: /STUN IPs/ })
      .closest('section')
    if (!creation || !stun) throw new Error('Missing IP evidence sections')
    expect(within(creation).getByText('8.8.8.8')).toBeVisible()
    expect(
      within(creation).queryByText('2001:4860::1234')
    ).not.toBeInTheDocument()
    expect(within(stun).getByText('2001:4860::1234')).toBeVisible()
    expect(within(stun).getByText(/Browser-reported, unverified/)).toBeVisible()
    expect(within(stun).getByText(/IPv6 ·/)).toBeVisible()
    expect(screen.getByText('Accounts sharing a STUN IPv6')).toBeVisible()
    expect(api.get).not.toHaveBeenCalled()
  })

  it('shows coverage and risk reasons, and opens evidence with the keyboard', async () => {
    const user = await renderRisk(activity())
    const card = await screen.findByRole('article')
    expect(within(card).getByText('75%')).toBeInTheDocument()
    expect(within(card).getByLabelText('Risk score')).toHaveTextContent(
      '50 / 100'
    )
    expect(screen.queryByText('api-key-name')).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'View risk evidence' })
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByText(/api-key-name/)).toBeVisible()
    expect(screen.getByText('Trigger threshold')).toBeVisible()
    expect(api.get).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('keeps long usernames wrapped and shows missing request data as unavailable', async () => {
    const name = 'long-user-'.repeat(30)
    const user = await renderRisk(
      activity({
        username: name,
        request_count: 0,
        ip_request_count: 0,
        ip_count: 0,
        successful_requests: 0,
        request_ips: [],
        request_tokens: [],
        request_token_count: 0,
      })
    )
    const heading = await screen.findByRole('heading', { name: `#149 ${name}` })
    expect(heading).toHaveClass('break-all')
    const metrics = screen.getByText('IP recording coverage').closest('dl')
    expect(metrics).toHaveClass(
      'grid-cols-2',
      'sm:grid-cols-4',
      'xl:grid-cols-8'
    )
    expect(
      screen.getByText('IP recording coverage').nextElementSibling
    ).toHaveTextContent('—')
    await user.click(screen.getByRole('button', { name: 'View risk evidence' }))
    expect(await screen.findByText('No recorded API IPs')).toBeVisible()
    expect(screen.getByText('No recorded requests')).toBeVisible()
    expect(screen.getByText('No shared creation IPs')).toBeVisible()
  })

  it('loads network information only after an explicit lookup', async () => {
    let resolveLookup!: (value: unknown) => void
    vi.mocked(api.get).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLookup = resolve
        })
    )
    const user = await renderRisk(activity())
    await user.click(
      await screen.findByRole('button', { name: 'View risk evidence' })
    )
    expect(api.get).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Look up network' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Loading...')
    resolveLookup({
      data: {
        success: true,
        data: {
          ip: '8.8.8.8',
          country: 'United States',
          region: '',
          city: '',
          connection: { asn: 15169, org: 'Google LLC', isp: 'Google' },
        },
      },
    })
    expect(await screen.findByText(/AS15169/)).toHaveTextContent('Google LLC')
    expect(api.get).toHaveBeenCalledWith('/api/risk/ip-info', {
      params: { ip: '8.8.8.8' },
    })
  })

  it('keeps evidence visible after lookup failure and supports retry', async () => {
    vi.mocked(api.get)
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            ip: '8.8.8.8',
            country: '',
            region: '',
            city: '',
            connection: { asn: 15169, org: 'Google LLC', isp: '' },
          },
        },
      })
    const user = await renderRisk(activity())
    await user.click(
      await screen.findByRole('button', { name: 'View risk evidence' })
    )
    await user.click(screen.getByRole('button', { name: 'Look up network' }))
    expect(await screen.findByText('IP lookup unavailable')).toBeVisible()
    expect(screen.getByText('8.8.8.8')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/AS15169/)).toBeVisible()
  })

  it('renders paginated cards and identifies partial analysis', async () => {
    vi.mocked(api.get).mockResolvedValue(
      response([activity()], { total: 21, partial: true })
    )
    const user = await renderRisk()
    expect(await screen.findByRole('article')).toHaveAccessibleName(
      '#149 activity-user'
    )
    expect(screen.getByText(/Partial analysis:/)).toBeVisible()
    expect(
      screen.getByText(/Analysis results are cached for 60 seconds/)
    ).toBeVisible()
    expect(api.get).toHaveBeenCalledWith('/api/risk/token-creations/users', {
      params: expect.objectContaining({
        include_ip: true,
        page: 1,
        page_size: 20,
      }),
    })
    await user.click(screen.getByRole('button', { name: 'Go to next page' }))
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith(
        '/api/risk/token-creations/users',
        { params: expect.objectContaining({ page: 2 }) }
      )
    )
    expect(
      screen.getByRole('combobox', { name: 'Risk level' })
    ).toHaveTextContent('All risk levels')
    await user.type(
      screen.getByRole('textbox', { name: 'Exact username' }),
      ' activity-user '
    )
    await user.type(
      screen.getByRole('textbox', { name: 'Exact IP address' }),
      '8.8.8.8'
    )
    await user.click(screen.getByRole('combobox', { name: 'Risk level' }))
    await user.click(await screen.findByRole('option', { name: 'High' }))
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith(
        '/api/risk/token-creations/users',
        {
          params: expect.objectContaining({
            page: 1,
            username: 'activity-user',
            ip: '8.8.8.8',
            severity: 'high',
          }),
        }
      )
    )
  })

  it('explains empty results and retries a failed list request', async () => {
    vi.mocked(api.get)
      .mockRejectedValueOnce(new Error('Analysis unavailable'))
      .mockResolvedValue(response([]))
    const user = await renderRisk()
    expect(
      await screen.findByText('Failed to load suspicious users')
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No suspicious users found')).toBeVisible()
    expect(
      screen.getByText(
        'No creation or API activity risk rules matched in the selected range.'
      )
    ).toBeVisible()
  })
  it('applies a custom date range across days and retains it when changing pages', async () => {
    vi.mocked(api.get).mockResolvedValue(response([activity()], { total: 21 }))
    const user = await renderRisk()
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: 'Date Range' }))
    fireEvent.change(screen.getByLabelText('Start Time'), {
      target: { value: '2026-11-01T00:00' },
    })
    fireEvent.change(screen.getByLabelText('End Time'), {
      target: { value: '2026-11-05T23:59' },
    })
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    const range = {
      start_timestamp: new Date('2026-11-01T00:00').getTime() / 1000,
      end_timestamp: new Date('2026-11-05T23:59').getTime() / 1000,
      cycle: undefined,
    }
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith(
        '/api/risk/token-creations/users',
        { params: expect.objectContaining({ ...range, page: 1 }) }
      )
    )
    await user.click(screen.getByRole('button', { name: 'Go to next page' }))
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith(
        '/api/risk/token-creations/users',
        { params: expect.objectContaining({ ...range, page: 2 }) }
      )
    )
  })

  it('rejects incomplete or reversed dates and allows a whole-day preset', async () => {
    vi.mocked(api.get).mockResolvedValue(response([]))
    const user = await renderRisk()
    await screen.findByText('No suspicious users found')
    await user.click(screen.getByRole('button', { name: 'Date Range' }))
    fireEvent.change(screen.getByLabelText('Start Time'), {
      target: { value: '2026-11-05T00:00' },
    })
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(
      screen.getByText('Select a valid start and end time.')
    ).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /2026-11-05 00:00/ }))
    fireEvent.change(screen.getByLabelText('End Time'), {
      target: { value: '2026-11-04T23:59' },
    })
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /2026-11-05 00:00/ }))
    await user.click(screen.getByRole('button', { name: '7 Days' }))
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith(
        '/api/risk/token-creations/users',
        {
          params: expect.objectContaining({
            start_timestamp: expect.any(Number),
            end_timestamp: expect.any(Number),
            cycle: undefined,
          }),
        }
      )
    )
    const params = vi.mocked(api.get).mock.calls.at(-1)?.[1]?.params
    expect(new Date(params.end_timestamp * 1000).getSeconds()).toBe(59)
    expect(params.end_timestamp).toBeGreaterThan(params.start_timestamp)
  })
})
