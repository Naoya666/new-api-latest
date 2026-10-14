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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { describe, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'

import { BillingSettings } from '../billing'

const optionKey = 'quota_setting.enable_empty_response_free'

describe('Empty response billing setting', () => {
  it.each([
    { saved: undefined, checked: false },
    { saved: 'false', checked: false },
    { saved: 'true', checked: true },
  ])(
    'loads $saved and saves the toggled policy',
    async ({ saved, checked }) => {
      const user = userEvent.setup()
      const i18n = createInstance()
      await i18n.init({
        lng: 'zh',
        resources: { zh },
        interpolation: { escapeValue: false },
      })
      vi.spyOn(api, 'get').mockResolvedValue({
        data: {
          success: true,
          data: saved === undefined ? [] : [{ key: optionKey, value: saved }],
        },
      })
      const put = vi.spyOn(api, 'put').mockResolvedValue({
        data: { success: true },
      })
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const queryClient = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      })
      const root = createRootRoute()
      const authenticated = createRoute({
        getParentRoute: () => root,
        id: '_authenticated',
      })
      const route = createRoute({
        getParentRoute: () => authenticated,
        path: 'system-settings/billing/$section',
        component: BillingSettings,
      })
      const router = createRouter({
        routeTree: root.addChildren([authenticated.addChildren([route])]),
        history: createMemoryHistory({
          initialEntries: ['/system-settings/billing/quota'],
        }),
      })
      render(
        <I18nextProvider i18n={i18n}>
          <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </I18nextProvider>
      )
      const control = await screen.findByRole('switch', {
        name: zh.translation['No Charge for Empty Responses'],
      })
      expect(control).toHaveAttribute('aria-checked', String(checked))
      control.focus()
      await user.keyboard(' ')
      expect(control).toHaveAttribute('aria-checked', String(!checked))
      await user.click(
        screen.getByRole('button', { name: zh.translation['Save Changes'] })
      )
      await waitFor(() => {
        expect(put).toHaveBeenCalledWith('/api/option/', {
          key: optionKey,
          value: !checked,
        })
      })
      queryClient.clear()
    }
  )
})
