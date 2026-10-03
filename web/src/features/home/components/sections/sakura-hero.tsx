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
import { Link } from '@tanstack/react-router'
import { BookOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useTheme } from '@/context/theme-provider'
import { useStatus } from '@/hooks/use-status'
import { cn } from '@/lib/utils'

import { HeroButtons } from '../hero-buttons'

export function SakuraHero(props: {
  className?: string
  isAuthenticated?: boolean
}) {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const { status } = useStatus()
  const docsUrl =
    (status?.docs_link as string | undefined) || 'https://docs.newapi.pro'
  const docsLink = docsUrl.startsWith('http') ? (
    <a href={docsUrl} target='_blank' rel='noopener noreferrer' />
  ) : (
    <Link to={docsUrl} />
  )

  return (
    <section
      className={cn('sakura-hero', props.className)}
      aria-labelledby='sakura-home-title'
    >
      <img
        className='sakura-hero-image'
        src={
          resolvedTheme === 'dark'
            ? '/images/night-sakura.webp'
            : '/images/spring-sakura.webp'
        }
        alt=''
        fetchPriority='high'
      />
      <div className='sakura-hero-shade' aria-hidden='true' />
      <div className='sakura-hero-layout'>
        <div className='sakura-hero-copy'>
          <article className='sakura-editorial-card'>
            {/* Japanese Artbook / Magazine Top Header Badge without harsh divider lines */}
            <div className='mb-5 flex items-center justify-between text-[11px] font-mono tracking-[0.2em] uppercase'>
              <span className='inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/15 px-3 py-1 font-semibold text-primary dark:text-[#ffd6ec] backdrop-blur-md shadow-xs'>
                <span className='size-1.5 rounded-full bg-primary animate-pulse' aria-hidden='true' />
                <span>刻の終着駅 · 永远的魔法</span>
              </span>
              <span className='hidden sm:inline text-[10px] tracking-widest text-muted-foreground dark:text-[#f0c8e2]/80 font-medium'>
                VOL. 01 / PROLOGUE
              </span>
            </div>

            {/* Main Quote Title */}
            <h1 id='sakura-home-title' className='sakura-quote font-serif font-semibold text-foreground dark:text-white'>
              {t('May the magic of happiness always accompany your life')}
            </h1>

            {/* Magazine Editorial Italic Subtitle */}
            <p className='mt-3.5 text-xs sm:text-sm font-serif italic text-muted-foreground/90 dark:text-[#eed5e5] tracking-wide leading-relaxed'>
              &ldquo;May the magic of happiness always accompany your life, through fleeting blossoms and starry night.&rdquo;
            </p>

            {/* Source & Metadata (Clean spacing, zero dividing lines) */}
            <div className='mt-5 flex flex-wrap items-center gap-2 text-xs text-foreground/90 dark:text-[#f4e6f1]'>
              <span className='sakura-source font-semibold text-foreground dark:text-[#fcedf7]'>《樱花萌放》</span>
              <span className='text-[11px] opacity-75 dark:text-[#e0c4d8]'>· さくら、もゆ。-as the Night&apos;s, Reincarnation-</span>
            </div>

            {/* Action Buttons */}
            <div className='mt-8 flex flex-wrap items-center gap-3.5'>
              <HeroButtons
                isAuthenticated={!!props.isAuthenticated}
                consoleEntry
              />
              <Button
                size='lg'
                role='link'
                nativeButton={false}
                className='h-11 px-5 border-border/60 bg-white/70 dark:bg-white/15 hover:bg-white/90 dark:hover:bg-white/25 text-foreground dark:text-white font-medium backdrop-blur-md transition-all duration-200 shadow-xs'
                variant='outline'
                render={docsLink}
              >
                <BookOpen className='mr-2 size-4 text-primary dark:text-[#ffd6ec]' aria-hidden='true' />
                {t('Integration Guide')}
              </Button>
            </div>

            {/* Editorial Footer Mark without harsh divider lines */}
            <div className='mt-6 flex items-center justify-between text-[10px] font-mono text-muted-foreground/75 dark:text-[#eed5e5]/70 font-medium'>
              <span>LAT. 35°41&apos;N / LONG. 139°41&apos;E</span>
              <span>MEMORIAL VISUAL EDITION</span>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
