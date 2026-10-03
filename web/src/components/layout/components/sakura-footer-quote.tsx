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

import { cn } from '@/lib/utils'

export const SAKURA_FOOTER_QUOTES = [
  '今の大雅を助けられる方法は、道具は、魔法は、ここには、ゆめのねどこにはないだろうけれど。',
  'でも、私の中にはそれはあるんだよ。',
  'この電話を君が切る。',
  'それを合図にしよう。',
  'そうすれば、全部元通りになるはずだから。',
  'それでもね、今日、ひとつだけ自分の気持ちについてわかったんだよ。',
  '大好き、私は君のことが大好きだよ。',
  'きみがこの世界生まれてきてくれて、本当に、よかった。',
]

export interface SakuraFooterQuoteProps {
  className?: string
  typingSpeed?: number
  pauseDuration?: number
  fadeDuration?: number
}

export function SakuraFooterQuote({
  className,
  typingSpeed = 70,
  pauseDuration = 2500,
  fadeDuration = 400,
}: SakuraFooterQuoteProps) {
  const [sentenceIndex, setSentenceIndex] = useState(0)
  const [charIndex, setCharIndex] = useState(0)
  const [isFading, setIsFading] = useState(false)

  useEffect(() => {
    if (isFading) {
      const timer = setTimeout(() => {
        setSentenceIndex((prev) => (prev + 1) % SAKURA_FOOTER_QUOTES.length)
        setCharIndex(0)
        setIsFading(false)
      }, fadeDuration)
      return () => clearTimeout(timer)
    }

    const currentSentence = SAKURA_FOOTER_QUOTES[sentenceIndex]

    if (charIndex < currentSentence.length) {
      const prevChar = currentSentence[charIndex - 1]
      const delay = prevChar === '、' || prevChar === '。' ? 220 : typingSpeed
      const timer = setTimeout(() => {
        setCharIndex((prev) => prev + 1)
      }, delay)
      return () => clearTimeout(timer)
    }

    const timer = setTimeout(() => {
      setIsFading(true)
    }, pauseDuration)
    return () => clearTimeout(timer)
  }, [sentenceIndex, charIndex, isFading, typingSpeed, pauseDuration, fadeDuration])

  const currentSentence = SAKURA_FOOTER_QUOTES[sentenceIndex]
  const displayedText = currentSentence.slice(0, charIndex)

  return (
    <div
      className={cn(
        'mt-3 min-h-[3.25rem] max-w-sm md:max-w-md select-none',
        className
      )}
      aria-label={currentSentence}
    >
      <p
        className={cn(
          'text-xs md:text-sm font-serif leading-relaxed tracking-wider text-muted-foreground transition-opacity duration-300',
          isFading ? 'opacity-0' : 'opacity-100'
        )}
      >
        <span>{displayedText}</span>
        <span
          className={cn(
            'ml-1 inline-block h-3.5 w-0.5 align-middle bg-primary/70 transition-opacity',
            isFading ? 'opacity-0' : 'animate-pulse'
          )}
          aria-hidden='true'
        />
      </p>
      <p className='mt-1 text-[11px] font-serif tracking-widest text-muted-foreground/60'>
        ——『さくら、もゆ。』
      </p>
    </div>
  )
}
