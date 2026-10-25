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
      <div className='station-auth-card station-bench-card w-full p-6 backdrop-blur-xl sm:p-8'>
        {/* Station Board Silhouette Header (駅名標 / 候车长椅站牌) */}
        <div className='border-border/60 mb-6 border-b pb-5'>
          <div className='flex items-start justify-between gap-3'>
            <div>
              <div className='mb-1 flex items-center gap-2'>
                <span className='bg-primary/15 text-primary border-primary/25 inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wider'>
                  SK-01
                </span>
                <span className='text-muted-foreground text-xs tracking-widest uppercase'>
                  {t('Platform Waiting Area')}
                </span>
              </div>
              <h2 className='text-foreground font-serif text-2xl font-bold tracking-tight'>
                {t('The Terminal Station')}
              </h2>
              <p className='text-muted-foreground mt-0.5 font-mono text-[11px] tracking-widest'>
                TOKI NO SHŪCHAKUEKI · 待合ベンチ
              </p>
            </div>

            {/* Bench & Station Lamp silhouette */}
            <div
              className='hidden flex-col items-end opacity-75 sm:flex'
              aria-hidden='true'
            >
              <svg
                className='text-primary h-9 w-18'
                viewBox='0 0 72 36'
                fill='none'
                stroke='currentColor'
                strokeWidth='1.5'
                strokeLinecap='round'
                strokeLinejoin='round'
              >
                {/* Station lantern */}
                <path d='M10 2v32M10 4h16l4 4' />
                <path d='M30 8v5' />
                <path
                  d='M27 13h6l-1 4h-4z'
                  fill='currentColor'
                  fillOpacity='0.2'
                />
                {/* Waiting bench */}
                <path d='M36 20h30' strokeWidth='2' />
                <path d='M36 15h30' />
                <path d='M40 15v17M62 15v17' strokeWidth='2' />
                <path d='M38 24h26' strokeWidth='1.2' />
              </svg>
            </div>
          </div>

          {/* Direction indicator */}
          <div className='bg-background/50 text-muted-foreground border-border/40 mt-3 flex items-center justify-between rounded-lg border px-3 py-1.5 font-serif text-[11px]'>
            <span>◀ 昨日の記憶</span>
            <span className='text-primary font-medium'>● 候车登车处 ●</span>
            <span>明日の光 ▶</span>
          </div>

          {/* Station Mode Switcher Tabs */}
          <div className='bg-muted/50 border-border/40 mt-3.5 grid grid-cols-2 gap-1 rounded-lg border p-1 text-xs'>
            <div className='bg-background text-primary flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium shadow-xs'>
              <span className='bg-primary h-1.5 w-1.5 rounded-full' />
              <span>
                {t('Board Train')}（{t('Sign in')}）
              </span>
            </div>
            <Link
              to='/sign-up'
              className='text-muted-foreground hover:text-foreground hover:bg-background/50 flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors'
            >
              <span>
                {t('Ticket Counter')}（{t('Buy Ticket')}）
              </span>
            </Link>
          </div>
        </div>

        <UserAuthForm redirectTo={redirect} />
        {status?.browser_review_enabled ? (
          <p className='text-muted-foreground mt-3 text-xs'>
            {t(
              'This site uses a browser identifier cookie lasting up to 180 days to review account associations. Successful login and API key creation records, including IP and User-Agent, are retained for 30 days.'
            )}
          </p>
        ) : null}

        {/* Navigation to ticket counter (sign up) */}
        <div className='border-border/50 mt-5 border-t pt-4 text-center'>
          <p className='text-muted-foreground text-xs'>
            {t("Don't have a ticket?")}{' '}
            <Link
              to='/sign-up'
              className='text-primary ml-1 font-medium hover:underline'
            >
              {t('Go to Ticket Counter')} ({t('Buy Ticket')}) →
            </Link>
          </p>
        </div>

        <TermsFooter
          variant='sign-in'
          status={status}
          className='pt-4 text-center'
        />
      </div>
    </AuthLayout>
  )
}
