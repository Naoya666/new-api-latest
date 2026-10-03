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
  createRootRoute,
  createRouter,
  createMemoryHistory,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ThemeCustomizationProvider } from '@/context/theme-customization-provider'
import { ThemeProvider, useTheme } from '@/context/theme-provider'
import { STATUS_QUERY_KEY } from '@/lib/status-query'

import { Hero } from '../components/sections/hero'

let client: QueryClient
beforeEach(() => {
  document.cookie = 'vite-ui-theme=; max-age=0; path=/'
  document.cookie = 'theme_preset=; max-age=0; path=/'
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-03T12:00:00Z'))
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})
afterEach(() => {
  client.clear()
  vi.restoreAllMocks()
})

function HomePreview() {
  const { setTheme } = useTheme()
  return (
    <>
      <button type='button' onClick={() => setTheme('light')}>
        Day preference
      </button>
      <Hero />
    </>
  )
}

async function renderHero(docsLink = 'https://example.com/guide') {
  client.setQueryData(STATUS_QUERY_KEY, { docs_link: docsLink })
  const route = createRootRoute({ component: HomePreview })
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider isHome>
        <ThemeCustomizationProvider>
          <RouterProvider router={router} />
        </ThemeCustomizationProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

it('offers console and administrator-configured guide links in the night hero', async () => {
  const view = await renderHero()
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
    'May the magic of happiness always accompany your life'
  )
  expect(screen.getByRole('link', { name: 'Enter Console' })).toHaveAttribute(
    'href',
    '/dashboard'
  )
  expect(
    screen.getByRole('link', { name: 'Integration Guide' })
  ).toHaveAttribute('href', 'https://example.com/guide')
  expect(view.container.querySelector('img')).toHaveAttribute(
    'src',
    '/images/night-sakura.webp'
  )
  expect(view.container.querySelector('img')).toHaveAttribute('alt', '')
})

it('retains the quote and operation links when switching to the day CG', async () => {
  const user = userEvent.setup()
  const view = await renderHero()
  await user.click(
    await screen.findByRole('button', { name: 'Day preference' })
  )
  expect(view.container.querySelector('img')).toHaveAttribute(
    'src',
    '/images/spring-sakura.webp'
  )
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'May the magic of happiness always accompany your life'
  )
  expect(screen.getByRole('link', { name: 'Enter Console' })).toHaveAttribute(
    'href',
    '/dashboard'
  )
})

it('uses the existing documentation fallback when no guide is configured', async () => {
  await renderHero('')
  expect(
    await screen.findByRole('link', { name: 'Integration Guide' })
  ).toHaveAttribute('href', 'https://docs.newapi.pro')
})

it('retains internal routing for an administrator-configured guide path', async () => {
  await renderHero('/about')
  expect(
    await screen.findByRole('link', { name: 'Integration Guide' })
  ).toHaveAttribute('href', '/about')
  expect(
    screen.getByRole('link', { name: 'Integration Guide' })
  ).not.toHaveAttribute('target')
})
