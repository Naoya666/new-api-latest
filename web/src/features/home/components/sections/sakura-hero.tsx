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
          {/* Keep the supplied Chinese quotation until translated versions are agreed. */}
          <h1 id='sakura-home-title' className='sakura-quote'>
            {t('May the magic of happiness always accompany your life')}
          </h1>
          <p className='sakura-source'>《樱花萌放》</p>
          <div className='mt-8 flex flex-wrap items-center gap-3'>
            <HeroButtons
              isAuthenticated={!!props.isAuthenticated}
              consoleEntry
            />
            <Button
              size='lg'
              role='link'
              nativeButton={false}
              className='h-11 px-5'
              variant='outline'
              render={docsLink}
            >
              <BookOpen className='mr-2 size-4' aria-hidden='true' />
              {t('Integration Guide')}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
