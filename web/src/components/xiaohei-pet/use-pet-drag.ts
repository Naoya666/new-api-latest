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
import { useSpring } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'

import { usePetStore, type PetPosition } from '@/stores/pet-store'

// The pinched fabric sits near the top-left of the head in drag.png,
// after the portrait is fitted into the square canvas.
export const PET_PICKUP_ANCHOR = { x: 0.44, y: 0.05 }

export function usePetDrag(size: number, reducedMotion: boolean) {
  const savedPosition = usePetStore((state) => state.position)
  const setPreferences = usePetStore((state) => state.setPreferences)
  const [position, setPosition] = useState<PetPosition | null>(savedPosition)
  const [dragging, setDragging] = useState(false)
  const tilt = useSpring(0, { stiffness: 160, damping: 12, mass: 0.7 })
  const latestPosition = useRef(position)
  const suppressClick = useRef(false)
  const drag = useRef<{
    id: number
    startX: number
    startY: number
    lastX: number
    moved: boolean
  } | null>(null)

  useEffect(() => {
    const constrain = () => {
      const current = latestPosition.current
      if (!current) return
      const next = {
        x: Math.max(8, Math.min(current.x, window.innerWidth - size - 8)),
        y: Math.max(8, Math.min(current.y, window.innerHeight - size - 8)),
      }
      latestPosition.current = next
      setPosition(next)
    }
    constrain()
    window.addEventListener('resize', constrain)
    return () => window.removeEventListener('resize', constrain)
  }, [size])

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    suppressClick.current = false
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (Math.abs(dx) + Math.abs(dy) > 6) current.moved = true
    if (!current.moved) return
    const next = {
      x: Math.max(
        8,
        Math.min(
          event.clientX - size * PET_PICKUP_ANCHOR.x,
          window.innerWidth - size - 8
        )
      ),
      y: Math.max(
        8,
        Math.min(
          event.clientY - size * PET_PICKUP_ANCHOR.y,
          window.innerHeight - size - 8
        )
      ),
    }
    if (!reducedMotion) {
      tilt.set(
        Math.max(-12, Math.min(12, (current.lastX - event.clientX) * 0.65))
      )
    }
    current.lastX = event.clientX
    latestPosition.current = next
    setPosition(next)
    setDragging(true)
  }

  const finishDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    suppressClick.current = current.moved || event.type !== 'pointerup'
    if (current.moved) setPreferences({ position: latestPosition.current })
    drag.current = null
    setDragging(false)
    tilt.set(0)
  }

  return {
    position,
    dragging,
    tilt,
    suppressClick,
    onPointerDown,
    onPointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onLostPointerCapture: finishDrag,
  }
}
