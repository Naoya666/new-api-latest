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
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

import { ThemeQuickSwitcher } from '@/components/theme-quick-switcher'
import {
  ThemeCustomizationProvider,
  useThemeCustomization,
} from '@/context/theme-customization-provider'
import { ThemeProvider, useTheme } from '@/context/theme-provider'

function Preferences() {
  const { resolvedTheme, resetTheme } = useTheme()
  const { customization, setPreset, resetCustomization } =
    useThemeCustomization()
  return (
    <>
      <output aria-label='Active appearance'>
        {resolvedTheme}/{customization.preset}
      </output>
      <ThemeQuickSwitcher />
      <button type='button' onClick={() => setPreset('default')}>
        Original palette
      </button>
      <button
        type='button'
        onClick={() => {
          resetTheme()
          resetCustomization()
        }}
      >
        Reset appearance
      </button>
    </>
  )
}

function Appearance() {
  return (
    <ThemeProvider>
      <ThemeCustomizationProvider>
        <Preferences />
      </ThemeCustomizationProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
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
  document.body.removeAttribute('data-theme-preset')
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('Appearance preferences', () => {
  it('defaults to night when the system prefers light', () => {
    render(<Appearance />)
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura'
    )
    expect(document.documentElement).toHaveClass('dark')
    expect(screen.getByRole('radio', { name: 'Night Sakura' })).toBeChecked()
    expect(
      screen.queryByRole('radio', { name: 'System' })
    ).not.toBeInTheDocument()
  })

  it('restores the selected day theme and original palette after remounting', async () => {
    const user = userEvent.setup()
    const view = render(<Appearance />)
    await user.click(screen.getByRole('radio', { name: 'Spring Day' }))
    await user.click(screen.getByRole('button', { name: 'Original palette' }))
    view.unmount()
    render(<Appearance />)
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/default'
    )
    expect(document.body).toHaveAttribute('data-theme-preset', 'default')
  })

  it('switches by keyboard and resets to the night palette', async () => {
    const user = userEvent.setup()
    render(<Appearance />)
    screen.getByRole('radio', { name: 'Night Sakura' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('radio', { name: 'Spring Day' })).toBeChecked()
    expect(document.documentElement).toHaveClass('light')
    await user.click(screen.getByRole('button', { name: 'Reset appearance' }))
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'dark/night-sakura'
    )
  })

  it.each(['system', 'invalid'])(
    'uses night for legacy or invalid saved mode %s',
    (saved) => {
      document.cookie = `vite-ui-theme=${saved}; path=/`
      document.cookie = 'theme_preset=unknown; path=/'
      render(<Appearance />)
      expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
        'dark/night-sakura'
      )
    }
  )

  it('keeps manual switching usable when cookie access throws', () => {
    vi.spyOn(Document.prototype, 'cookie', 'get').mockImplementation(() => {
      throw new Error('Storage blocked')
    })
    vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => {
      throw new Error('Storage blocked')
    })
    render(<Appearance />)
    fireEvent.click(screen.getByRole('radio', { name: 'Spring Day' }))
    fireEvent.click(screen.getByRole('button', { name: 'Original palette' }))
    expect(screen.getByLabelText('Active appearance')).toHaveTextContent(
      'light/default'
    )
  })
})
