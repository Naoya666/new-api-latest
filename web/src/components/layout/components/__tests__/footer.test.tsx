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
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeCustomizationProvider } from '@/context/theme-customization-provider'
import { ThemeProvider } from '@/context/theme-provider'
import {
  formatBillingCurrencyFromUSD,
  formatCurrencyFromUSD,
  getCurrencyLabel,
} from '@/lib/currency'
import { useAuthStore } from '@/stores/auth-store'

import { Footer } from '../footer'
import { PublicHeader } from '../public-header'
import {
  SakuraFooterQuote,
  SAKURA_FOOTER_QUOTES,
} from '../sakura-footer-quote'

let client: QueryClient

beforeEach(() => {
  document.cookie = 'theme_preset=; max-age=0; path=/'
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(() => {
  client.clear()
  vi.useRealTimers()
})

async function renderWithProviders(ui: React.ReactNode) {
  const rootRoute = createRootRoute({ component: () => <>{ui}</> })
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ThemeCustomizationProvider>
          <RouterProvider router={router} />
        </ThemeCustomizationProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

describe('SakuraFooterQuote', () => {
  it('types characters progressively and advances to subsequent sentences', async () => {
    vi.useFakeTimers()

    const { container } = render(
      <SakuraFooterQuote
        typingSpeed={50}
        pauseDuration={1000}
        fadeDuration={300}
      />
    )

    // Initial state: starts typing
    expect(container).toHaveTextContent('——『さくら、もゆ。』')

    // Advance by several characters
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(container.textContent).toContain('今')

    // Advance to complete first sentence
    for (let i = 0; i < 60; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
    }
    expect(container.textContent).toContain(SAKURA_FOOTER_QUOTES[0])

    // Advance past pause (1000ms) and fade-out (300ms) to trigger the second sentence
    for (let i = 0; i < 20; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
    }

    // Advance to type part of second sentence
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
    }
    expect(container.textContent).toContain('でも')
  })
})

describe('Footer theme integration', () => {
  it('renders classic Japanese monologue when night-sakura preset is active', async () => {
    document.cookie = 'theme_preset=night-sakura; path=/'
    const view = await renderWithProviders(<Footer />)

    expect(view.container).toHaveTextContent('——『さくら、もゆ。』')
    expect(
      screen.queryByText('Powerful API Management Platform')
    ).not.toBeInTheDocument()
  })

  it('renders default platform slogan when standard preset is active', async () => {
    document.cookie = 'theme_preset=default; path=/'
    const view = await renderWithProviders(<Footer />)

    expect(
      screen.getByText('Powerful API Management Platform')
    ).toBeInTheDocument()
    expect(view.container).not.toHaveTextContent('——『さくら、もゆ。』')
  })
})

describe('PublicHeader version presentation', () => {
  beforeEach(() => {
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'admin',
      role: 10,
    })
  })

  afterEach(() => {
    useAuthStore.getState().auth.reset()
  })

  it('hides update and version presentation in night-sakura theme', async () => {
    document.cookie = 'theme_preset=night-sakura; path=/'
    const view = await renderWithProviders(<PublicHeader />)

    expect(
      view.container.querySelector('button[aria-label*="version" i]')
    ).not.toBeInTheDocument()
    expect(
      view.container.querySelector('button[aria-label*="版本" i]')
    ).not.toBeInTheDocument()
    expect(view.container).not.toHaveTextContent('未知版本')
  })

  it('shows version action in default theme for administrators', async () => {
    document.cookie = 'theme_preset=default; path=/'
    const view = await renderWithProviders(<PublicHeader />)

    expect(
      view.container.querySelector(
        'button[aria-label*="version" i], button[aria-label*="版本" i]'
      )
    ).toBeInTheDocument()
  })
})

describe('Night Sakura currency and layout integration', () => {
  it('formats currency as chocolate (🍫) when night-sakura theme preset is active', () => {
    document.body.setAttribute('data-theme-preset', 'night-sakura')
    expect(formatCurrencyFromUSD(10)).toContain('🍫')
    expect(formatBillingCurrencyFromUSD(3)).toContain('🍫')
    expect(getCurrencyLabel()).toBe('🍫')
    document.body.removeAttribute('data-theme-preset')
  })

  it('formats currency as USD ($) when standard theme preset is active', () => {
    document.body.setAttribute('data-theme-preset', 'default')
    expect(formatCurrencyFromUSD(10)).toBe('$10')
    expect(formatBillingCurrencyFromUSD(3)).toBe('$3')
    expect(getCurrencyLabel()).toBe('USD')
    document.body.removeAttribute('data-theme-preset')
  })

  it('renders PublicHeader with data-slot="public-header"', async () => {
    const view = await renderWithProviders(<PublicHeader />)
    const header = view.container.querySelector(
      'header[data-slot="public-header"]'
    )
    expect(header).toBeInTheDocument()
  })
})

