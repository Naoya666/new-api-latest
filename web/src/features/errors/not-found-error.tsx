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
import { useNavigate, useRouter } from '@tanstack/react-router'
import { Home, RotateCcw, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useThemeCustomization } from '@/context/theme-customization-provider'

export function NotFoundError() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { history } = useRouter()
  const { customization } = useThemeCustomization()
  const isSakura = customization.preset === 'night-sakura'

  if (isSakura) {
    return (
      <div className='flex h-svh w-full items-center justify-center p-4'>
        <div className='relative mx-auto flex max-w-lg flex-col items-center justify-center overflow-hidden rounded-2xl border border-pink-200/60 bg-gradient-to-b from-card to-pink-50/20 p-8 text-center shadow-lg shadow-pink-500/5 backdrop-blur-xs dark:border-pink-500/20 dark:to-pink-950/10 sm:p-10'>
          <div className='inline-flex items-center gap-1.5 rounded-full border border-pink-300/60 bg-pink-50/80 px-3 py-1 font-serif text-xs font-semibold text-pink-700 tracking-wide dark:border-pink-500/30 dark:bg-pink-950/40 dark:text-pink-300'>
            <Sparkles className='size-3.5 text-pink-500 animate-pulse' />
            <span>404 · {t('Yume no Nedoko')}</span>
          </div>

          <h1 className='mt-5 font-serif text-2xl font-bold tracking-tight text-foreground sm:text-3xl'>
            {t('Reached the End of Time')}
          </h1>

          <p className='mt-3 font-serif text-sm leading-relaxed text-muted-foreground/90 italic'>
            “{t(
              'It seems we have reached the end of time... Why not change direction, or rest for a while at Yume no Nedoko?'
            )}”
          </p>

          <div className='mt-8 flex flex-wrap items-center justify-center gap-3'>
            <Button
              variant='outline'
              onClick={() => history.go(-1)}
              className='gap-2 border-pink-200/80 hover:bg-pink-50/50 dark:border-pink-500/30 dark:hover:bg-pink-950/30'
            >
              <RotateCcw className='size-4' />
              {t('Rest for a while (Go Back)')}
            </Button>
            <Button
              onClick={() => navigate({ to: '/' })}
              className='gap-2 bg-primary font-serif shadow-xs'
            >
              <Home className='size-4' />
              {t('Board Tram to Terminal (Home)')}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className='h-svh'>
      <div className='m-auto flex h-full w-full flex-col items-center justify-center gap-2'>
        <h1 className='text-[7rem] leading-tight font-bold'>404</h1>
        <span className='font-medium'>{t('Oops! Page Not Found!')}</span>
        <p className='text-muted-foreground text-center'>
          {t("It seems like the page you're looking for")} <br />
          {t('does not exist or might have been removed.')}
        </p>
        <div className='mt-6 flex gap-4'>
          <Button variant='outline' onClick={() => history.go(-1)}>
            {t('Go Back')}
          </Button>
          <Button onClick={() => navigate({ to: '/' })}>
            {t('Back to Home')}
          </Button>
        </div>
      </div>
    </div>
  )
}
