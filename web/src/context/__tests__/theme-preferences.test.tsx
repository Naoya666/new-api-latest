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
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeQuickSwitcher } from '@/components/theme-quick-switcher'
import { ThemeSwitch } from '@/components/theme-switch'
import {
  ThemeCustomizationProvider,
  useThemeCustomization,
} from '@/context/theme-customization-provider'
import { ThemeProvider, useTheme } from '@/context/theme-provider'
import { getBeijingHomeTheme } from '@/lib/home-theme'

function Preferences() {
  const { resolvedTheme, resetTheme, setTheme, isPreview } = useTheme()
  const { customization, setPreset } = useThemeCustomization()
  return (
    <>
      <output aria-label='Active appearance'>
        {resolvedTheme}/{customization.preset}/
        {isPreview ? 'preview' : 'automatic'}
      </output>
      <ThemeQuickSwitcher />
      <ThemeSwitch />
      <button type='button' onClick={() => setPreset('default')}>
        Original palette
      </button>
      <button type='button' onClick={resetTheme}>
        Automatic schedule
      </button>
      <button type='button' onClick={() => setTheme('dark')}>
        Night preview
      </button>
    </>
  )
}

function Appearance(props: { isHome?: boolean }) {
  return (
    <ThemeProvider isHome={props.isHome ?? true}>
      <ThemeCustomizationProvider>
        <Preferences />
      </ThemeCustomizationProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-10-03T04:00:00Z'))
  for (const name of [
    'vite-ui-theme',
    'theme_preset',
    'theme_font',
    'theme_radius',
    'theme_scale',
    'theme_content_layout',
  ]) {
    document.cookie = `${name}=; path=/; max-age=0`
  }
  document.documentElement.className = ''
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Beijing home schedule', () => {
  it.each([
    ['2026-10-02T21:59:59.999Z', 'dark'],
    ['2026-10-02T22:00:00Z', 'light'],
    ['2026-10-03T09:59:59.999Z', 'light'],
    ['2026-10-03T10:00:00Z', 'dark'],
    ['2026-10-03T16:00:00Z', 'dark'],
  ])(
    'uses %s as Beijing time and selects %s independently of browser timezone',
    (time, theme) => {
      expect(getBeijingHomeTheme(Date.parse(time))).toBe(theme)
    }
  )

  it('ignores a saved night preference during Beijing daytime', () => {
    document.cookie = 'vite-ui-theme=dark; path=/'
    render(<Appearance />)
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/night-sakura/automatic'
    )
    expect(document.documentElement).toHaveClass('light')
  })

  it('keeps manual preview in memory and resumes the schedule after remounting', () => {
    const view = render(<Appearance />)
    fireEvent.click(screen.getByRole('radio', { name: 'Night Sakura' }))
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura/preview'
    )
    expect(document.cookie).not.toContain('vite-ui-theme=')
    view.unmount()
    render(<Appearance />)
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/night-sakura/automatic'
    )
  })

  it('keeps palette customization persistent while home preview is temporary', () => {
    const view = render(<Appearance />)
    fireEvent.click(screen.getByRole('button', { name: 'Original palette' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Night Sakura' }))
    view.unmount()
    render(<Appearance />)
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/default/automatic'
    )
  })

  it('switches automatically at Beijing 18:00 even with an active preview', () => {
    vi.setSystemTime(new Date('2026-10-03T09:59:59Z'))
    render(<Appearance />)
    fireEvent.click(screen.getByRole('radio', { name: 'Spring Day' }))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura/automatic'
    )
  })

  it('switches automatically at Beijing 06:00 without reloading', () => {
    vi.setSystemTime(new Date('2026-10-02T21:59:59Z'))
    render(<Appearance />)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/night-sakura/automatic'
    )
  })

  it('recovers the current schedule after a suspended tab regains focus', () => {
    render(<Appearance />)
    vi.setSystemTime(new Date('2026-10-03T12:00:00Z'))
    fireEvent(window, new Event('focus'))
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura/automatic'
    )
  })

  it('returns to the automatic schedule from a keyboard-selected preview', async () => {
    vi.useRealTimers()
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-03T04:00:00Z'))
    const user = userEvent.setup()
    render(<Appearance />)
    screen.getByRole('radio', { name: 'Spring Day' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Night Sakura' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Automatic schedule' }))
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/night-sakura/automatic'
    )
  })

  it('keeps the console light and clears the preview when navigating away from home', () => {
    vi.setSystemTime(new Date('2026-10-03T12:00:00Z'))
    const view = render(<Appearance />)
    fireEvent.click(screen.getByRole('radio', { name: 'Spring Day' }))
    view.rerender(<Appearance isHome={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Night preview' }))
    expect(document.documentElement).toHaveClass('light')
    expect(
      screen.queryByRole('radio', { name: 'Night Sakura' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Toggle theme' })
    ).not.toBeInTheDocument()
    view.rerender(<Appearance isHome />)
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura/automatic'
    )
  })

  it('allows home preview when storage access is unavailable', () => {
    vi.spyOn(Document.prototype, 'cookie', 'get').mockImplementation(() => {
      throw new Error('Storage blocked')
    })
    render(<Appearance />)
    fireEvent.click(screen.getByRole('radio', { name: 'Night Sakura' }))
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura/preview'
    )
  })
})
