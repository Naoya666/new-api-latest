import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ThemeCustomizationProvider } from '@/context/theme-customization-provider'

import { NotFoundError } from '../not-found-error'

const mockNavigate = vi.fn()
const mockGo = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useRouter: () => ({ history: { go: mockGo } }),
}))

describe('NotFoundError', () => {
  afterEach(() => {
    vi.clearAllMocks()
    document.cookie = 'theme_preset=; max-age=0; path=/'
  })

  it('renders Yume no Nedoko warm message when night-sakura theme is active', async () => {
    const user = userEvent.setup()
    render(
      <ThemeCustomizationProvider>
        <NotFoundError />
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('404 · Yume no Nedoko')).toBeVisible()
    expect(screen.getByText('Reached the End of Time')).toBeVisible()
    expect(
      screen.getByText(/It seems we have reached the end of time/)
    ).toBeVisible()

    const backButton = screen.getByRole('button', {
      name: 'Rest for a while (Go Back)',
    })
    const homeButton = screen.getByRole('button', {
      name: 'Board Tram to Terminal (Home)',
    })

    expect(backButton).toBeVisible()
    expect(homeButton).toBeVisible()

    await user.click(backButton)
    expect(mockGo).toHaveBeenCalledWith(-1)

    await user.click(homeButton)
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/' })
  })

  it('renders standard 404 message when standard theme is active', async () => {
    document.cookie = 'theme_preset=default; path=/'
    const user = userEvent.setup()

    render(
      <ThemeCustomizationProvider>
        <NotFoundError />
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('404')).toBeVisible()
    expect(screen.getByText('Oops! Page Not Found!')).toBeVisible()

    const backButton = screen.getByRole('button', { name: 'Go Back' })
    const homeButton = screen.getByRole('button', { name: 'Back to Home' })

    expect(backButton).toBeVisible()
    expect(homeButton).toBeVisible()

    await user.click(backButton)
    expect(mockGo).toHaveBeenCalledWith(-1)

    await user.click(homeButton)
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/' })
  })
})
