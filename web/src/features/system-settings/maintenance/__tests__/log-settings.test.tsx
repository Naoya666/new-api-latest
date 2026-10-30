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
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { LogSettingsSection } from '../log-settings-section'

function LogSettings(props: { globalEnabled: boolean }) {
  const [actions, setActions] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setActions} />
      <SettingsPageProvider actionsContainer={actions}>
        <LogSettingsSection
          defaultEnabled
          defaultGlobalIPEnabled={props.globalEnabled}
        />
      </SettingsPageProvider>
    </>
  )
}

describe('global API IP logging settings', () => {
  it.each([false, true])(
    'changing the global policy from %s saves the boolean and refreshes public status',
    async (globalEnabled) => {
      vi.spyOn(api, 'get').mockImplementation(async (url) => ({
        data: {
          success: true,
          data:
            url === '/api/performance/logs'
              ? { enabled: false, log_dir: '', file_count: 0, total_size: 0 }
              : null,
        },
      }))
      const put = vi
        .spyOn(api, 'put')
        .mockResolvedValue({ data: { success: true } })
      const client = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      })
      client.setQueryData(['status'], {
        global_api_ip_log_enabled: globalEnabled,
      })
      const user = userEvent.setup()
      const view = render(
        <QueryClientProvider client={client}>
          <LogSettings globalEnabled={globalEnabled} />
        </QueryClientProvider>
      )
      const toggle = screen.getByRole('switch', {
        name: 'Record API IP addresses globally',
      })
      expect(toggle).toHaveAttribute('aria-checked', String(globalEnabled))
      expect(toggle).toHaveAccessibleDescription(
        /subsequent API usage and error logs for all users/
      )
      await user.click(toggle)
      await user.click(
        screen.getByRole('button', { name: 'Save log settings' })
      )
      await waitFor(() =>
        expect(put).toHaveBeenCalledWith('/api/option/', {
          key: 'GlobalApiIPLogEnabled',
          value: !globalEnabled,
        })
      )
      await waitFor(() =>
        expect(client.getQueryState(['status'])?.isInvalidated).toBe(true)
      )
      view.unmount()
      client.clear()
    }
  )
})
