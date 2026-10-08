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
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/use-media-query'
import { usePetStore, type PetPosition } from '@/stores/pet-store'

import { TransparentMedia } from './transparent-media'

const SIZE = 148

export function XiaoHeiPet() {
  const { t } = useTranslation()
  const hidden = usePetStore((state) => state.hidden)
  const savedPosition = usePetStore((state) => state.position)
  const setPreferences = usePetStore((state) => state.setPreferences)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [position, setPosition] = useState<PetPosition | null>(savedPosition)
  const [happy, setHappy] = useState(false)
  const [bubble, setBubble] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)
  const drag = useRef<{
    id: number
    x: number
    y: number
    left: number
    top: number
    moved: boolean
  } | null>(null)
  const latestPosition = useRef(position)
  const suppressClick = useRef(false)

  useEffect(() => {
    const constrain = () => {
      const current = latestPosition.current
      if (!current) return
      const next = {
        x: Math.max(8, Math.min(current.x, window.innerWidth - SIZE - 8)),
        y: Math.max(8, Math.min(current.y, window.innerHeight - SIZE - 8)),
      }
      latestPosition.current = next
      setPosition(next)
    }
    constrain()
    window.addEventListener('resize', constrain)
    return () => window.removeEventListener('resize', constrain)
  }, [])

  useEffect(() => {
    if (hidden) return
    const greeting = window.setTimeout(() => setBubble(true), 1200)
    const chatter = window.setInterval(() => setBubble(true), 40000)
    return () => {
      window.clearTimeout(greeting)
      window.clearInterval(chatter)
    }
  }, [hidden])

  useEffect(() => {
    if (!bubble) return
    const timer = window.setTimeout(() => {
      setBubble(false)
      if (reducedMotion || videoFailed) setHappy(false)
    }, 4200)
    return () => window.clearTimeout(timer)
  }, [bubble, happy, reducedMotion, videoFailed])

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    const rect = event.currentTarget.getBoundingClientRect()
    suppressClick.current = false
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (Math.abs(dx) + Math.abs(dy) > 6) current.moved = true
    if (!current.moved) return
    const next = {
      x: Math.max(8, Math.min(current.left + dx, window.innerWidth - SIZE - 8)),
      y: Math.max(8, Math.min(current.top + dy, window.innerHeight - SIZE - 8)),
    }
    latestPosition.current = next
    setPosition(next)
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    suppressClick.current = current.moved
    if (current.moved) setPreferences({ position: latestPosition.current })
    drag.current = null
  }

  return createPortal(
    hidden ? (
      <Button
        variant='outline'
        size='icon'
        className='fixed right-6 bottom-6 z-40 size-11 overflow-hidden rounded-full shadow-lg'
        aria-label={t('Summon Xiaohei')}
        onClick={() => setPreferences({ hidden: false })}
      >
        <img src='/pet/poster.webp' alt='' className='size-full object-cover' />
      </Button>
    ) : (
      <div
        className='fixed z-40 size-[148px] max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)]'
        style={
          position
            ? { left: position.x, top: position.y }
            : { bottom: 28, right: 28 }
        }
      >
        {bubble && (
          <div
            role='status'
            className='bg-popover text-popover-foreground pointer-events-none absolute right-0 bottom-full mb-2 w-full max-w-[calc(100vw-16px)] rounded-xl border p-3 text-sm shadow-lg'
          >
            {happy
              ? t('Hey! That tickles!')
              : t('Xiaohei is here to keep you company!')}
          </div>
        )}
        <Button
          variant='ghost'
          className='size-full cursor-grab touch-none p-0 hover:bg-transparent active:cursor-grabbing'
          aria-label={t('Play with Xiaohei')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            drag.current = null
            suppressClick.current = true
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onClick={(event) => {
            if (suppressClick.current && event.detail !== 0) return
            setHappy(true)
            setBubble(true)
          }}
        >
          <TransparentMedia
            key={happy ? 'happy' : 'idle'}
            src={happy ? '/pet/happy.mp4' : '/pet/idle.mp4'}
            poster='/pet/poster.webp'
            static={reducedMotion || videoFailed}
            loop={!happy}
            onEnded={() => setHappy(false)}
            onError={() => {
              setVideoFailed(true)
              setHappy(false)
            }}
          />
        </Button>
        <Button
          variant='secondary'
          size='icon-xs'
          className='absolute top-0 right-0 rounded-full shadow-sm'
          aria-label={t('Hide Xiaohei')}
          onClick={() => {
            setPreferences({ hidden: true })
            setBubble(false)
            setHappy(false)
          }}
        >
          <span aria-hidden='true'>×</span>
        </Button>
      </div>
    ),
    document.body
  )
}
