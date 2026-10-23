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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { RegistrationCodesSection } from '../registration-codes-section'

function renderManagement() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <RegistrationCodesSection />
    </QueryClientProvider>
  )
  return userEvent.setup()
}

const code = {
  id: 1,
  code: 'shared-secret',
  remark: 'Weekend',
  enabled: true,
  max_uses: 100,
  used_count: 2,
  starts_at: 0,
  expires_at: 0,
  created_at: 1,
}

it('masks shared codes, displays usage, and edits capacity without resetting spent uses', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { items: [code], total: 1 } },
  })
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  const user = renderManagement()
  await screen.findByText('Weekend')
  expect(screen.queryByText('shared-secret')).not.toBeInTheDocument()
  expect(screen.getByText('2 / 100')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const dialog = await screen.findByRole('dialog')
  const limit = within(dialog).getByLabelText('Registration limit')
  expect(limit).toHaveAttribute('min', '2')
  expect(
    within(dialog).getByRole('button', { name: 'Starts at' })
  ).toBeInTheDocument()
  expect(
    within(dialog).getByRole('button', { name: 'Expires at' })
  ).toBeInTheDocument()
  await user.clear(limit)
  await user.type(limit, '200')
  await user.click(within(dialog).getByRole('switch', { name: 'Enabled' }))
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/registration-code/1',
      expect.objectContaining({
        max_uses: 200,
        enabled: false,
        starts_at: 0,
        expires_at: 0,
      })
    )
  )
  expect(put.mock.calls[0][1]).not.toHaveProperty('used_count')
})

it('creates a batch of shared codes with a finite usage limit and optional permanent validity', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { items: [], total: 0 } },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const user = renderManagement()
  await user.click(
    screen.getByRole('button', { name: 'Create registration codes' })
  )
  const dialog = await screen.findByRole('dialog')
  const count = within(dialog).getByLabelText('Number of codes')
  await user.clear(count)
  await user.type(count, '3')
  await user.click(
    within(dialog).getByRole('button', { name: 'Never expires' })
  )
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/registration-code/',
      expect.objectContaining({
        count: 3,
        max_uses: 100,
        enabled: true,
        expires_at: 0,
      })
    )
  )
})

it('shows retry after a list failure and recovers to an empty list', async () => {
  vi.spyOn(api, 'get')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      data: { success: true, data: { items: [], total: 0 } },
    })
  const user = renderManagement()
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Retry' })
    ).not.toBeInTheDocument()
  )
  expect(
    screen.getByRole('button', { name: 'Create registration codes' })
  ).toBeEnabled()
})
