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

import { usePetStore } from '@/stores/pet-store'

import { XiaoHeiPet } from '..'
import { clearPetBackground } from '../background'
import { TransparentMedia } from '../transparent-media'

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  localStorage.clear()
  usePetStore.setState({ hidden: false, position: null })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Xiaohei interaction', () => {
  it('supports keyboard play, hiding and summoning across remounts', async () => {
    const user = userEvent.setup()
    const view = render(<XiaoHeiPet />)
    const pet = screen.getByRole('button', { name: 'Play with Xiaohei' })
    pet.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('Hey! That tickles!')
    await user.click(screen.getByRole('button', { name: 'Hide Xiaohei' }))
    expect(
      screen.queryByRole('button', { name: 'Play with Xiaohei' })
    ).not.toBeInTheDocument()
    expect(
      JSON.parse(localStorage.getItem('xiaohei-pet:v1') ?? '{}').hidden
    ).toBe(true)
    view.unmount()
    render(<XiaoHeiPet />)
    await user.click(screen.getByRole('button', { name: 'Summon Xiaohei' }))
    expect(
      screen.getByRole('button', { name: 'Play with Xiaohei' })
    ).toBeVisible()
  })

  it('shows a static poster for reduced motion and dismisses the interaction bubble', () => {
    vi.useFakeTimers()
    render(<XiaoHeiPet />)
    const pet = screen.getByRole('button', { name: 'Play with Xiaohei' })
    expect(pet.querySelector('video')).toBeNull()
    expect(pet.querySelector('canvas')).toBeInTheDocument()
    fireEvent.click(pet)
    expect(screen.getByRole('status')).toBeVisible()
    act(() => vi.advanceTimersByTime(4200))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('falls back to the poster when the animation cannot load', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: () => false,
    }))
    render(<XiaoHeiPet />)
    const pet = screen.getByRole('button', { name: 'Play with Xiaohei' })
    fireEvent.click(pet)
    expect(pet.querySelector('video')).toHaveAttribute('src', '/pet/happy.mp4')
    const happyVideo = pet.querySelector('video')
    if (!happyVideo) throw new Error('Happy animation missing')
    fireEvent.ended(happyVideo)
    expect(pet.querySelector('video')).toHaveAttribute('src', '/pet/idle.mp4')
    const idleVideo = pet.querySelector('video')
    if (!idleVideo) throw new Error('Idle animation missing')
    fireEvent.error(idleVideo)
    expect(pet.querySelector('video')).toBeNull()
    expect(pet.querySelector('canvas')).toBeInTheDocument()
  })

  it('persists dragging without playing, and keeps the pet inside a resized viewport', () => {
    class PetPointerEvent extends MouseEvent {
      pointerId = 1
      isPrimary = true
    }
    vi.stubGlobal('PointerEvent', PetPointerEvent)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(20, 20, 148, 148)
    )
    const view = render(<XiaoHeiPet />)
    const pet = screen.getByRole('button', { name: 'Play with Xiaohei' })
    Object.defineProperty(pet, 'setPointerCapture', { value: vi.fn() })
    fireEvent.pointerDown(pet, { clientX: 40, clientY: 40, button: 0 })
    fireEvent.pointerMove(pet, { clientX: 240, clientY: 240 })
    fireEvent.pointerUp(pet, { clientX: 240, clientY: 240 })
    fireEvent.click(pet, { detail: 1 })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(
      JSON.parse(localStorage.getItem('xiaohei-pet:v1') ?? '{}').position
    ).toEqual({ x: 174.88, y: 232.6 })
    view.unmount()
    render(<XiaoHeiPet />)
    const restored = screen.getByRole('button', { name: 'Play with Xiaohei' })
    expect(restored.parentElement).toHaveStyle({
      left: '174.88px',
      top: '232.6px',
    })
    vi.stubGlobal('innerWidth', 200)
    vi.stubGlobal('innerHeight', 200)
    fireEvent.resize(window)
    expect(restored.parentElement).toHaveStyle({ left: '44px', top: '44px' })
  })

  it('keeps hide and summon working when storage writes fail', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable')
    })
    render(<XiaoHeiPet />)
    fireEvent.click(screen.getByRole('button', { name: 'Hide Xiaohei' }))
    fireEvent.click(screen.getByRole('button', { name: 'Summon Xiaohei' }))
    expect(
      screen.getByRole('button', { name: 'Play with Xiaohei' })
    ).toBeVisible()
  })
})

describe('Pet background transparency', () => {
  it('removes connected white background while preserving enclosed white clothing and colored edges', () => {
    const data = new Uint8ClampedArray(5 * 5 * 4).fill(255)
    for (const pixel of [6, 7, 8, 11, 13, 16, 17, 18]) {
      data.set([80, 50, 60, 255], pixel * 4)
    }
    data.set([245, 230, 235, 255], 0)
    clearPetBackground({ width: 5, height: 5, data } as ImageData)
    expect(data[4 * 4 + 3]).toBe(0)
    expect(data[12 * 4 + 3]).toBe(255)
    expect(data[6 * 4 + 3]).toBe(255)
    expect(data[3]).toBe(255)
  })
})

describe('Pet pickup', () => {
  it.each(['pointerUp', 'pointerCancel', 'lostPointerCapture'] as const)(
    'shows a static pickup pose while dragging and restores idle on %s',
    (finish) => {
      vi.useFakeTimers()
      vi.spyOn(window, 'matchMedia').mockReturnValue({
        ...window.matchMedia('(prefers-reduced-motion: reduce)'),
        matches: false,
      })
      class PetPointerEvent extends MouseEvent {
        pointerId = 1
        isPrimary = true
      }
      vi.stubGlobal('PointerEvent', PetPointerEvent)
      render(<XiaoHeiPet />)
      const pet = screen.getByRole('button', { name: 'Play with Xiaohei' })
      Object.defineProperty(pet, 'setPointerCapture', { value: vi.fn() })
      fireEvent.pointerDown(pet, { clientX: 100, clientY: 100, button: 0 })
      expect(pet).not.toHaveAttribute('data-dragging')
      expect(pet.querySelector('video')).toHaveAttribute('src', '/pet/idle.mp4')
      fireEvent.pointerMove(pet, { clientX: 200, clientY: 150 })
      expect(pet).toHaveAttribute('data-dragging', 'true')
      act(() => vi.advanceTimersByTime(6000))
      expect(screen.getByRole('status')).toHaveTextContent(
        'Waa~ Put me down! (っ╥﹏╥)っ'
      )
      expect(pet.querySelector('video')).toBeNull()
      fireEvent[finish](pet)
      expect(pet).not.toHaveAttribute('data-dragging')
      expect(pet.querySelector('video')).toHaveAttribute('src', '/pet/idle.mp4')
      fireEvent.click(pet, { detail: 1 })
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    }
  )

  it('fits a portrait pickup image without stretching it and falls back when it cannot load', () => {
    const drawImage = vi.fn()
    const context = {
      clearRect: vi.fn(),
      drawImage,
      getImageData: () => ({
        width: 444,
        height: 444,
        data: new Uint8ClampedArray(444 * 444 * 4),
      }),
      putImageData: vi.fn(),
    }
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(
      context as unknown as CanvasRenderingContext2D
    )
    class PosterImage extends EventTarget {
      naturalWidth = 400
      naturalHeight = 500
      src = ''
      getAttribute() {
        return this.src
      }
    }
    const poster = new PosterImage()
    vi.stubGlobal(
      'Image',
      class {
        constructor() {
          return poster
        }
      }
    )
    render(
      <TransparentMedia
        src='/pet/idle.mp4'
        poster='/pet/drag.png'
        fallbackPoster='/pet/poster.webp'
        static
      />
    )
    expect(poster.src).toBe('/pet/drag.png')
    act(() => poster.dispatchEvent(new Event('load')))
    expect(drawImage).toHaveBeenCalledWith(
      poster,
      expect.closeTo(44.4),
      0,
      expect.closeTo(355.2),
      444
    )
    act(() => poster.dispatchEvent(new Event('error')))
    expect(poster.src).toBe('/pet/poster.webp')
  })
})
