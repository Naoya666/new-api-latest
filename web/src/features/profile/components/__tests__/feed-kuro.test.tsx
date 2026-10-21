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
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { createAppQueryClient } from '@/lib/query-client'

import { feedKuro, getKuroFeedQuota } from '../../api'
import { FeedKuroButton } from '../feed-kuro-button'

vi.mock('../../api', () => ({ feedKuro: vi.fn(), getKuroFeedQuota: vi.fn() }))

beforeEach(async () => {
  await i18next.changeLanguage('en')
  vi.mocked(getKuroFeedQuota).mockResolvedValue({
    success: true,
    data: { quota: 100 },
  })
  vi.mocked(feedKuro).mockResolvedValue({ success: true })
})

afterEach(() => vi.resetAllMocks())

function renderButton() {
  const client = createAppQueryClient()
  client.setQueryData(['checkin-status', '2026-10'], { current_quota: 100 })
  const onSuccess = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <FeedKuroButton onSuccess={onSuccess} />
    </QueryClientProvider>
  )
  return { client, onSuccess }
}

describe('feeding Kuro', () => {
  it('opens a confirmation with the requested Chinese thanks and cancels without clearing quota', async () => {
    i18next.addResourceBundle('zh', 'translation', zh.translation)
    await i18next.changeLanguage('zh')
    renderButton()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '投喂小黑' }))
    expect(await screen.findByRole('alertdialog')).toBeVisible()
    expect(screen.getByText(/……特意留给我的吗？/)).toHaveTextContent(
      '虽、虽然不知道该怎么报答你……但这份心意，小黑会好好珍惜的。'
    )
    expect(screen.getByText(/……特意留给我的吗？/)).toHaveTextContent(
      '谢谢你……今天也辛苦了。'
    )
    expect(
      screen.getByText('确认后清除剩余额度，没有任何奖励，且无法恢复。')
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: '先留着' }))
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
    expect(feedKuro).not.toHaveBeenCalled()
  })

  it('requires confirmation, blocks repeat clicks while pending, then refreshes balance and check-in eligibility', async () => {
    let finish!: () => void
    vi.mocked(feedKuro).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ success: true })
        })
    )
    const { client, onSuccess } = renderButton()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Feed Kuro' }))
    const confirm = await screen.findByRole('button', {
      name: 'Confirm feeding and clear quota',
    })
    expect(feedKuro).not.toHaveBeenCalled()
    await user.click(confirm)
    expect(screen.getByRole('button', { name: 'Loading...' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Keep it for now' })
    ).toBeDisabled()
    finish()
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
    expect(feedKuro).toHaveBeenCalledExactlyOnceWith(100)
    expect(onSuccess).toHaveBeenCalledOnce()
    expect(
      client.getQueryState(['checkin-status', '2026-10'])?.isInvalidated
    ).toBe(true)
  })

  it('disables confirmation for an empty balance', async () => {
    vi.mocked(getKuroFeedQuota).mockResolvedValue({
      success: true,
      data: { quota: 0 },
    })
    renderButton()
    await userEvent.click(screen.getByRole('button', { name: 'Feed Kuro' }))
    expect(
      await screen.findByRole('button', {
        name: 'Confirm feeding and clear quota',
      })
    ).toBeDisabled()
    expect(feedKuro).not.toHaveBeenCalled()
  })

  it('requires a fresh preview after a balance conflict and never reports success', async () => {
    const error = new AxiosError('Conflict')
    error.response = {
      status: 409,
      data: { code: 'QUOTA_CHANGED' },
    } as AxiosError['response']
    vi.mocked(feedKuro).mockRejectedValue(error)
    const { onSuccess } = renderButton()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Feed Kuro' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Confirm feeding and clear quota',
      })
    )
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
    expect(onSuccess).not.toHaveBeenCalled()
    expect(feedKuro).toHaveBeenCalledOnce()
  })

  it('keeps the confirmation open after a server failure and allows retry', async () => {
    vi.mocked(feedKuro).mockResolvedValue({
      success: false,
      message: 'Service unavailable',
    })
    const { onSuccess } = renderButton()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Feed Kuro' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Confirm feeding and clear quota',
      })
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Confirm feeding and clear quota' })
      ).toBeEnabled()
    )
    expect(screen.getByRole('alertdialog')).toBeVisible()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
