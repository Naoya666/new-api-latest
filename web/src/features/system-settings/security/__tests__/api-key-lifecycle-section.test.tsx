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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { ApiKeyLifecycleSection } from '../api-key-lifecycle-section'

vi.mock('@/lib/api', () => ({ api: { put: vi.fn() } }))
let client: QueryClient | undefined
let actions: HTMLDivElement | undefined
afterEach(() => {
  client?.clear()
  actions?.remove()
})

it('saves the independent STUN switch and custom server list through system options', async () => {
  vi.mocked(api.put).mockResolvedValue({ data: { success: true } })
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  actions = document.createElement('div')
  document.body.append(actions)
  render(
    <QueryClientProvider client={client}>
      <SettingsPageProvider actionsContainer={actions}>
        <ApiKeyLifecycleSection
          defaultValues={{
            'token_setting.periodic_expiration_enabled': false,
            'token_setting.periodic_expiration_time': '12:00',
            'token_setting.creation_ip_record_enabled': false,
            'token_setting.stun_ip_record_enabled': false,
            'token_setting.stun_servers':
              'stun:stun.chat.bilibili.com:3478\nstun:stun.l.google.com:19302',
          }}
        />
      </SettingsPageProvider>
    </QueryClientProvider>
  )
  const user = userEvent.setup()
  const toggle = screen.getByRole('switch', {
    name: 'Collect STUN IPs when creating API keys',
  })
  expect(toggle).not.toBeChecked()
  const servers = screen.getByRole('textbox', { name: 'STUN servers' })
  expect(servers).toHaveValue(
    'stun:stun.chat.bilibili.com:3478\nstun:stun.l.google.com:19302'
  )
  await user.click(toggle)
  await user.clear(servers)
  await user.type(servers, 'stun:custom.example.com:3478')
  await user.click(
    screen.getByRole('button', { name: 'Save API key lifecycle' })
  )
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith('/api/option/', {
      key: 'token_setting.stun_servers',
      value: 'stun:custom.example.com:3478',
    })
  )
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'token_setting.stun_ip_record_enabled',
    value: true,
  })
  expect(api.put).toHaveBeenCalledTimes(2)
})
