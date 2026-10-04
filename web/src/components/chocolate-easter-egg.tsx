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
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

interface TooltipCoords {
  visible: boolean
  x: number
  y: number
  placement: 'top' | 'bottom'
}

/**
 * Global Easter egg: Hovering over the chocolate emoji (🍫) reveals
 * Kuro's special chocolate tooltip with smooth animation and retro/sakura flair.
 */
export function ChocolateEasterEgg() {
  const { t } = useTranslation()
  const [tooltip, setTooltip] = useState<TooltipCoords>({
    visible: false,
    x: 0,
    y: 0,
    placement: 'top',
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return
    }

    function handlePointerMove(e: PointerEvent) {
      const target = e.target as HTMLElement | null
      if (!target?.textContent?.includes('🍫')) {
        setTooltip((prev) => (prev.visible ? { ...prev, visible: false } : prev))
        return
      }

      // Traverse text nodes to accurately isolate the 🍫 glyph's client rectangle
      const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
      let textNode = walker.nextNode()
      let foundRect: DOMRect | null = null

      while (textNode && !foundRect) {
        const text = textNode.textContent ?? ''
        let idx = text.indexOf('🍫')
        while (idx !== -1) {
          const range = document.createRange()
          range.setStart(textNode, idx)
          range.setEnd(textNode, idx + 2) // 🍫 UTF-16 length is 2
          const rects = range.getClientRects()
          for (let i = 0; i < rects.length; i++) {
            const r = rects[i]
            // Add a 4px comfort margin for ease of hovering
            if (
              e.clientX >= r.left - 4 &&
              e.clientX <= r.right + 4 &&
              e.clientY >= r.top - 4 &&
              e.clientY <= r.bottom + 4
            ) {
              foundRect = r
              break
            }
          }
          if (foundRect) break
          idx = text.indexOf('🍫', idx + 2)
        }
        textNode = walker.nextNode()
      }

      if (foundRect) {
        const centerX = foundRect.left + foundRect.width / 2
        const isNearTop = foundRect.top < 45
        setTooltip({
          visible: true,
          x: Math.round(centerX),
          y: Math.round(isNearTop ? foundRect.bottom : foundRect.top),
          placement: isNearTop ? 'bottom' : 'top',
        })
      } else {
        setTooltip((prev) => (prev.visible ? { ...prev, visible: false } : prev))
      }
    }

    function handlePointerLeave() {
      setTooltip((prev) => (prev.visible ? { ...prev, visible: false } : prev))
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    document.addEventListener('mouseleave', handlePointerLeave)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('mouseleave', handlePointerLeave)
    }
  }, [])

  if (!tooltip.visible || typeof document === 'undefined') {
    return null
  }

  const isTop = tooltip.placement === 'top'

  return createPortal(
    <div
      role='tooltip'
      style={{
        left: `${tooltip.x}px`,
        top: `${tooltip.y}px`,
      }}
      className={cn(
        'pointer-events-none fixed z-[9999] -translate-x-1/2 select-none',
        isTop ? '-translate-y-full pb-2' : 'translate-y-0 pt-2',
        'animate-in fade-in-0 zoom-in-95 duration-150 ease-out'
      )}
    >
      <div className='flex items-center gap-1.5 rounded-full border border-pink-200/50 bg-card/95 px-2.5 py-1 text-xs font-medium text-foreground shadow-lg backdrop-blur-md dark:border-pink-400/25 dark:bg-[#1a1220]/95 dark:text-pink-100'>
        <span className='text-sm' aria-hidden='true'>
          🍫
        </span>
        <span className='font-serif tracking-wide'>
          {t("Kuro's Special Chocolate")}
        </span>
      </div>
      <div
        className={cn(
          'mx-auto size-2 rotate-45 bg-card/95 dark:bg-[#1a1220]/95',
          isTop
            ? '-translate-y-1 border-r border-b border-pink-200/50 dark:border-pink-400/25'
            : 'translate-y-[-1.5rem] border-t border-l border-pink-200/50 dark:border-pink-400/25'
        )}
        aria-hidden='true'
      />
    </div>,
    document.body
  )
}
