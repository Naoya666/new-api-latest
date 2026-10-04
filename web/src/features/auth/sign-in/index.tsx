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
import { Link, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { TermsFooter } from '../components/terms-footer'
import { UserAuthForm } from './components/user-auth-form'

export function SignIn() {
  const { t } = useTranslation()
  const { redirect } = useSearch({ from: '/(auth)/sign-in' })
  const { status } = useStatus()

  return (
    <AuthLayout>
      <div className='station-auth-card station-bench-card w-full p-6 sm:p-8 backdrop-blur-xl'>
        {/* Station Board Silhouette Header (駅名標 / 候车长椅站牌) */}
        <div className='mb-6 border-b border-border/60 pb-5'>
          <div className='flex items-start justify-between gap-3'>
            <div>
              <div className='flex items-center gap-2 mb-1'>
                <span className='inline-flex items-center justify-center rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary border border-primary/25 tracking-wider'>
                  SK-01
                </span>
                <span className='text-xs text-muted-foreground tracking-widest uppercase'>
                  {t('Platform Waiting Area')}
                </span>
              </div>
              <h2 className='text-2xl font-bold tracking-tight text-foreground font-serif'>
                {t('The Terminal Station')}
              </h2>
              <p className='text-[11px] text-muted-foreground tracking-widest font-mono mt-0.5'>
                TOKI NO SHŪCHAKUEKI · 待合ベンチ
              </p>
            </div>

            {/* Bench & Station Lamp silhouette */}
            <div className='hidden sm:flex flex-col items-end opacity-75' aria-hidden='true'>
              <svg className='h-9 w-18 text-primary' viewBox='0 0 72 36' fill='none' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'>
                {/* Station lantern */}
                <path d='M10 2v32M10 4h16l4 4' />
                <path d='M30 8v5' />
                <path d='M27 13h6l-1 4h-4z' fill='currentColor' fillOpacity='0.2' />
                {/* Waiting bench */}
                <path d='M36 20h30' strokeWidth='2' />
                <path d='M36 15h30' />
                <path d='M40 15v17M62 15v17' strokeWidth='2' />
                <path d='M38 24h26' strokeWidth='1.2' />
              </svg>
            </div>
          </div>

          {/* Direction indicator */}
          <div className='mt-3 flex items-center justify-between rounded-lg bg-background/50 px-3 py-1.5 text-[11px] text-muted-foreground border border-border/40 font-serif'>
            <span>◀ 昨日の記憶</span>
            <span className='font-medium text-primary'>● 候车登车处 ●</span>
            <span>明日の光 ▶</span>
          </div>

          {/* Station Mode Switcher Tabs */}
          <div className='mt-3.5 grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1 text-xs border border-border/40'>
            <div className='flex items-center justify-center gap-1.5 rounded-md bg-background px-3 py-1.5 font-medium text-primary shadow-xs'>
              <span className='h-1.5 w-1.5 rounded-full bg-primary' />
              <span>{t('Board Train')}（{t('Sign in')}）</span>
            </div>
            <Link
              to='/sign-up'
              className='flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-muted-foreground hover:text-foreground hover:bg-background/50 transition-colors'
            >
              <span>{t('Ticket Counter')}（{t('Buy Ticket')}）</span>
            </Link>
          </div>
        </div>

        <UserAuthForm redirectTo={redirect} />

        {/* Navigation to ticket counter (sign up) */}
        <div className='mt-5 border-t border-border/50 pt-4 text-center'>
          <p className='text-xs text-muted-foreground'>
            {t("Don't have a ticket?")}{' '}
            <Link
              to='/sign-up'
              className='font-medium text-primary hover:underline ml-1'
            >
              {t('Go to Ticket Counter')} ({t('Buy Ticket')}) →
            </Link>
          </p>
        </div>

        <TermsFooter
          variant='sign-in'
          status={status}
          className='text-center pt-4'
        />
      </div>
    </AuthLayout>
  )
}
