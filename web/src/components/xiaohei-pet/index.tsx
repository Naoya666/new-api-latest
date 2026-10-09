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
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'
import { usePetStore } from '@/stores/pet-store'

import { TransparentMedia } from './transparent-media'
import { PET_PICKUP_ANCHOR, usePetDrag } from './use-pet-drag'

const SIZE = 148
const PICKUP_ORIGIN = `${PET_PICKUP_ANCHOR.x * 100}% ${PET_PICKUP_ANCHOR.y * 100}%`

export function XiaoHeiPet() {
  const { t } = useTranslation()
  const hidden = usePetStore((state) => state.hidden)
  const setPreferences = usePetStore((state) => state.setPreferences)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const petDrag = usePetDrag(SIZE, reducedMotion)
  const [happy, setHappy] = useState(false)
  const [bubble, setBubble] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)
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

  let bubbleText = t('Xiaohei is here to keep you company!')
  if (happy) bubbleText = t('Hey! That tickles!')
  if (petDrag.dragging) bubbleText = t('Waa~ Put me down! (っ╥﹏╥)っ')

  let mediaKey = happy ? 'happy' : 'idle'
  if (petDrag.dragging) mediaKey = 'drag'

  const releasePet: typeof petDrag.onPointerUp = (event) => {
    if (petDrag.dragging) {
      setHappy(false)
      setBubble(false)
    }
    petDrag.onPointerUp(event)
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
          petDrag.position
            ? { left: petDrag.position.x, top: petDrag.position.y }
            : { bottom: 28, right: 28 }
        }
      >
        {(bubble || petDrag.dragging) && (
          <div
            role='status'
            className={cn(
              'bg-popover text-popover-foreground pointer-events-none absolute right-0 w-full max-w-[calc(100vw-16px)] rounded-xl border p-3 text-sm shadow-lg',
              petDrag.position && petDrag.position.y < 100
                ? 'top-full mt-2'
                : 'bottom-full mb-2'
            )}
          >
            {bubbleText}
          </div>
        )}
        <Button
          variant='ghost'
          className='size-full cursor-grab touch-none p-0 hover:bg-transparent active:cursor-grabbing'
          aria-label={t('Play with Xiaohei')}
          data-dragging={petDrag.dragging || undefined}
          onPointerDown={petDrag.onPointerDown}
          onPointerMove={petDrag.onPointerMove}
          onPointerUp={releasePet}
          onPointerCancel={releasePet}
          onLostPointerCapture={releasePet}
          onClick={(event) => {
            if (petDrag.suppressClick.current && event.detail !== 0) return
            setHappy(true)
            setBubble(true)
          }}
        >
          <motion.div
            className='pointer-events-none size-full'
            style={{
              rotate: reducedMotion ? 0 : petDrag.tilt,
              transformOrigin: PICKUP_ORIGIN,
            }}
          >
            <motion.div
              className='size-full'
              style={{ transformOrigin: PICKUP_ORIGIN }}
              animate={{
                rotate: petDrag.dragging && !reducedMotion ? [-3, 3, -3] : 0,
              }}
              transition={
                petDrag.dragging && !reducedMotion
                  ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.15 }
              }
            >
              <TransparentMedia
                key={mediaKey}
                src={happy ? '/pet/happy.mp4' : '/pet/idle.mp4'}
                poster={petDrag.dragging ? '/pet/drag.png' : '/pet/poster.webp'}
                fallbackPoster='/pet/poster.webp'
                static={petDrag.dragging || reducedMotion || videoFailed}
                loop={!happy}
                onEnded={() => setHappy(false)}
                onError={() => {
                  setVideoFailed(true)
                  setHappy(false)
                }}
              />
            </motion.div>
          </motion.div>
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
