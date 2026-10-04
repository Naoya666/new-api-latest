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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { SakuraTicketCard } from '../sakura-ticket-card'

describe('SakuraTicketCard', () => {
  it('renders train details, station stamp and boarding action', async () => {
    const onRedeem = vi.fn()
    const onRedemptionCodeChange = vi.fn()
    const user = userEvent.setup()

    render(
      <SakuraTicketCard
        redemptionCode='TICKET-123'
        onRedemptionCodeChange={onRedemptionCodeChange}
        onRedeem={onRedeem}
        redeeming={false}
        topupLink='https://example.com/topup'
      />
    )

    expect(
      screen.getByText('Time Ticket to the Terminal of Time')
    ).toBeVisible()
    expect(screen.getByText(/Time Tram Special Express/)).toBeVisible()
    expect(
      screen.getByText('This World ➔ Terminal of Time')
    ).toBeVisible()
    expect(screen.getByText('Boarding Memorial')).toBeVisible()
    expect(screen.getByText(/Ticket Stamp/)).toBeVisible()

    const input = screen.getByRole('textbox', {
      name: 'Enter time ticket redemption code',
    })
    expect(input).toHaveValue('TICKET-123')

    const button = screen.getByRole('button', {
      name: 'Punch Ticket & Board',
    })
    expect(button).toBeEnabled()

    await user.click(button)
    expect(onRedeem).toHaveBeenCalledTimes(1)

    expect(screen.getByRole('link', { name: /Get time ticket here/ })).toHaveAttribute(
      'href',
      'https://example.com/topup'
    )
  })

  it('shows checking state when redeeming', () => {
    render(
      <SakuraTicketCard
        redemptionCode='TICKET-123'
        onRedemptionCodeChange={vi.fn()}
        onRedeem={vi.fn()}
        redeeming
      />
    )

    const button = screen.getByRole('button', {
      name: 'Checking Ticket...',
    })
    expect(button).toBeDisabled()
  })
})
