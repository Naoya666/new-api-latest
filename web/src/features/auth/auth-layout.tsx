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
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'

type AuthLayoutProps = {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()

  return (
    <div className='relative min-h-svh w-full overflow-x-hidden overflow-y-auto'>
      {/* Background image: local Sakura Moyu station waiting room */}
      <img
        src='/images/waiting-room-sakura.webp'
        alt='Station Waiting Room'
        className='fixed inset-0 h-full w-full object-cover object-center pointer-events-none -z-20 filter contrast-[1.02] brightness-95 dark:brightness-80 dark:contrast-105'
      />

      {/* Atmospheric mist and vignette overlay */}
      <div className='fixed inset-0 pointer-events-none -z-10 bg-radial from-transparent via-background/35 to-background/75 dark:via-[#0d0a14]/40 dark:to-[#0d0a14]/85' />
      <div className='fixed inset-0 pointer-events-none -z-10 backdrop-blur-[2px]' />

      {/* Subtle floating sakura petals */}
      <div className='fixed inset-0 pointer-events-none -z-5 overflow-hidden' aria-hidden='true'>
        <span className='sakura-petal' style={{ left: '8%', width: '12px', height: '16px', animationDuration: '14s', animationDelay: '0s' }} />
        <span className='sakura-petal' style={{ left: '22%', width: '10px', height: '14px', animationDuration: '18s', animationDelay: '3s' }} />
        <span className='sakura-petal' style={{ left: '45%', width: '14px', height: '18px', animationDuration: '16s', animationDelay: '7s' }} />
        <span className='sakura-petal' style={{ left: '68%', width: '11px', height: '15px', animationDuration: '20s', animationDelay: '2s' }} />
        <span className='sakura-petal' style={{ left: '86%', width: '13px', height: '17px', animationDuration: '15s', animationDelay: '5s' }} />
      </div>

      {/* Station Navigation Header */}
      <header className='relative z-10 flex items-center justify-between px-4 py-4 sm:px-8 sm:py-6'>
        <Link
          to='/'
          className='flex items-center gap-3 transition-opacity hover:opacity-85'
        >
          <div className='relative h-9 w-9 rounded-full ring-2 ring-primary/30 p-0.5 bg-background/60 backdrop-blur-md'>
            {loading ? (
              <Skeleton className='absolute inset-0 rounded-full' />
            ) : (
              <img
                src={logo}
                alt={t('Logo')}
                className='h-full w-full rounded-full object-cover'
              />
            )}
          </div>
          <div className='flex flex-col'>
            {loading ? (
              <Skeleton className='h-5 w-24' />
            ) : (
              <div className='flex items-center gap-2'>
                <h1 className='text-base font-semibold tracking-wide sm:text-lg text-foreground font-serif'>
                  {systemName}
                </h1>
                <span className='hidden sm:inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary border border-primary/20'>
                  {t('Waiting Room for the Terminal Station')}
                </span>
              </div>
            )}
            <span className='text-[11px] text-muted-foreground tracking-wider'>
              TOKI NO SHŪCHAKUEKI · 待合室
            </span>
          </div>
        </Link>

        {/* Station Stop Indicator Plaque */}
        <div className='hidden md:flex items-center gap-2 rounded-full border border-border/80 bg-background/60 px-4 py-1.5 text-xs text-muted-foreground shadow-xs backdrop-blur-md'>
          <span className='text-muted-foreground/80'>◀ 春の夢</span>
          <span className='h-3 w-px bg-border' />
          <span className='font-medium text-primary font-serif'>刻の終着駅</span>
          <span className='h-3 w-px bg-border' />
          <span className='text-muted-foreground/80'>未来へ ▶</span>
        </div>

        <Link
          to='/'
          className='text-xs font-medium text-muted-foreground hover:text-primary transition-colors flex items-center gap-1 rounded-md px-2.5 py-1.5 bg-background/50 hover:bg-background/80 border border-border/50 backdrop-blur-sm'
        >
          <span>← {t('Home')}</span>
        </Link>
      </header>

      {/* Main card center container */}
      <main className='relative z-10 flex min-h-[calc(100svh-5rem)] items-center justify-center p-4 sm:p-8'>
        <div className='w-full sm:w-[480px]'>
          {children}
        </div>
      </main>
    </div>
  )
}
