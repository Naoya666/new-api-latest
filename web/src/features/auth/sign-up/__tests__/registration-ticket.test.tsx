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
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SignUpForm } from '../components/sign-up-form'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

async function renderRegistration(status: Record<string, unknown> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const policy = {
    register_enabled: true,
    registration_code_enabled: true,
    ...status,
  }
  client.setQueryData(['status'], policy)
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: policy },
  })
  const root = createRootRoute()
  const registration = createRoute({
    getParentRoute: () => root,
    path: '/register',
    component: SignUpForm,
  })
  const router = createRouter({
    routeTree: root.addChildren([registration]),
    history: createMemoryHistory({ initialEntries: ['/register'] }),
  })
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    )
  })
  return { client, user: userEvent.setup() }
}

it('requires a ticket before displaying password and OAuth registration and allows changing it', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { expires_at: Math.floor(Date.now() / 1000) + 600 },
    },
  })
  const { user } = await renderRegistration({
    github_oauth: true,
    github_client_id: 'test-client',
  })
  expect(screen.queryByLabelText('Username')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: /Continue with GitHub/ })
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Verify ticket' })).toBeDisabled()
  await user.type(screen.getByLabelText('Registration code'), ' shared-code ')
  await user.click(screen.getByRole('button', { name: 'Verify ticket' }))
  await screen.findByLabelText('Username')
  expect(
    screen.getByRole('button', { name: /Continue with GitHub/ })
  ).toBeInTheDocument()
  expect(post).toHaveBeenCalledWith(
    '/api/registration-code/verify',
    { code: 'shared-code' },
    { skipAuthRefresh: true }
  )
  expect(screen.getByRole('status')).toHaveTextContent('Ticket verified')
  await user.click(
    screen.getByRole('button', { name: 'Change registration code' })
  )
  expect(screen.getByLabelText('Registration code')).toBeInTheDocument()
  expect(screen.queryByLabelText('Username')).not.toBeInTheDocument()
})

it('keeps registration locked after an invalid ticket and allows retrying', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValueOnce({ data: { success: false, message: 'Unavailable' } })
    .mockResolvedValueOnce({
      data: {
        success: true,
        data: { expires_at: Math.floor(Date.now() / 1000) + 600 },
      },
    })
  const { user } = await renderRegistration()
  await user.type(screen.getByLabelText('Registration code'), 'incorrect')
  await user.click(screen.getByRole('button', { name: 'Verify ticket' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Ticket verification failed'
  )
  expect(screen.queryByLabelText('Username')).not.toBeInTheDocument()
  await user.clear(screen.getByLabelText('Registration code'))
  await user.type(screen.getByLabelText('Registration code'), 'valid-code')
  await user.click(screen.getByRole('button', { name: 'Verify ticket' }))
  await screen.findByLabelText('Username')
  expect(post).toHaveBeenCalledTimes(2)
})

it('disables ticket input and duplicate submissions while verification is pending', async () => {
  let finish: () => void = () => undefined
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  vi.spyOn(api, 'post').mockImplementation(async () => {
    await pending
    return {
      data: {
        success: true,
        data: { expires_at: Math.floor(Date.now() / 1000) + 600 },
      },
    }
  })
  const { user } = await renderRegistration()
  await user.type(screen.getByLabelText('Registration code'), 'valid-code')
  await user.click(screen.getByRole('button', { name: 'Verify ticket' }))
  expect(screen.getByLabelText('Registration code')).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Checking Ticket...' })
  ).toBeDisabled()
  await act(async () => finish())
  await screen.findByLabelText('Username')
})

it('allows ordinary registration when ticket validation is disabled', async () => {
  await renderRegistration({ registration_code_enabled: false })
  expect(screen.getByLabelText('Username')).toBeInTheDocument()
  expect(screen.queryByLabelText('Registration code')).not.toBeInTheDocument()
})

it('keeps registration closed when the global switch is disabled', async () => {
  await renderRegistration({ register_enabled: false })
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      'Registration is currently closed.'
    )
  )
  expect(screen.queryByLabelText('Registration code')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Username')).not.toBeInTheDocument()
})

it('shows only enabled registration methods after ticket verification', async () => {
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { expires_at: Math.floor(Date.now() / 1000) + 600 },
    },
  })
  const { user } = await renderRegistration({
    password_register_enabled: false,
    github_oauth: true,
    github_client_id: 'test-client',
  })
  await user.type(screen.getByLabelText('Registration code'), 'valid-code')
  await user.click(screen.getByRole('button', { name: 'Verify ticket' }))
  await screen.findByRole('button', { name: /Continue with GitHub/ })
  expect(screen.queryByLabelText('Username')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Buy Ticket' })
  ).not.toBeInTheDocument()
})

it('refreshes registration policy after a rejected ticket and respects a newly closed registration window', async () => {
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: false, message: 'Unavailable' },
  })
  const { user } = await renderRegistration()
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { register_enabled: false, registration_code_enabled: true },
    },
  })
  await user.type(screen.getByLabelText('Registration code'), 'old-code')
  await user.click(screen.getByRole('button', { name: 'Verify ticket' }))
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      'Registration is currently closed.'
    )
  )
  expect(screen.queryByLabelText('Registration code')).not.toBeInTheDocument()
})
