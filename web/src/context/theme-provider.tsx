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
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import {
  getBeijingHomeTheme,
  getNextBeijingThemeChange,
} from '@/lib/home-theme'

type Theme = 'dark' | 'light' | 'system'
type ResolvedTheme = Exclude<Theme, 'system'>

type ThemeProviderProps = {
  children: React.ReactNode
  isHome?: boolean
}

type ThemeProviderState = {
  defaultTheme: ResolvedTheme
  resolvedTheme: ResolvedTheme
  theme: ResolvedTheme
  isHome: boolean
  isPreview: boolean
  setTheme: (theme: Theme) => void
  resetTheme: () => void
}

const ThemeContext = createContext<ThemeProviderState>({
  defaultTheme: 'light',
  resolvedTheme: 'light',
  theme: 'light',
  isHome: false,
  isPreview: false,
  setTheme: () => {},
  resetTheme: () => {},
})

export function ThemeProvider(props: ThemeProviderProps) {
  const isHome = props.isHome ?? false
  const [automaticTheme, setAutomaticTheme] = useState(getBeijingHomeTheme)
  const [previewTheme, setPreviewTheme] = useState<ResolvedTheme | null>(null)
  const homeTheme = previewTheme ?? automaticTheme
  const resolvedTheme = isHome ? homeTheme : 'light'

  useEffect(() => {
    let timer: number
    const refreshTime = () => {
      const now = Date.now()
      const nextTheme = getBeijingHomeTheme(now)
      if (nextTheme !== automaticTheme) {
        setAutomaticTheme(nextTheme)
        setPreviewTheme(null)
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(
        refreshTime,
        getNextBeijingThemeChange(now) - now
      )
    }
    refreshTime()
    // Suspended tabs and changed system clocks should recover on return.
    window.addEventListener('focus', refreshTime)
    document.addEventListener('visibilitychange', refreshTime)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refreshTime)
      document.removeEventListener('visibilitychange', refreshTime)
    }
  }, [automaticTheme])

  useEffect(() => {
    if (!isHome) setPreviewTheme(null)
  }, [isHome])

  useEffect(() => {
    const root = document.documentElement
    root.classList.remove('light', 'dark')
    root.classList.add(resolvedTheme)
    document.body.dataset.themePage = isHome ? 'home' : 'console'
    document
      .querySelector("meta[name='theme-color']")
      ?.setAttribute(
        'content',
        resolvedTheme === 'dark' ? '#0d0a14' : '#faf6f8'
      )
  }, [isHome, resolvedTheme])

  const setTheme = useCallback(
    (theme: Theme) => {
      if (!isHome) return
      setPreviewTheme(theme === 'system' ? null : theme)
    },
    [isHome]
  )

  const resetTheme = useCallback(() => {
    setAutomaticTheme(getBeijingHomeTheme())
    setPreviewTheme(null)
  }, [])

  const value = useMemo(
    () => ({
      defaultTheme: isHome ? automaticTheme : ('light' as const),
      resolvedTheme,
      theme: resolvedTheme,
      isHome,
      isPreview: isHome && previewTheme !== null,
      setTheme,
      resetTheme,
    }),
    [automaticTheme, isHome, previewTheme, resolvedTheme, setTheme, resetTheme]
  )

  return <ThemeContext value={value}>{props.children}</ThemeContext>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext)
