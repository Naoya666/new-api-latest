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

import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { TermsFooter } from '../components/terms-footer'
import { SignUpForm } from './components/sign-up-form'

export function SignUp() {
  const { t } = useTranslation()
  const { status } = useStatus()

  return (
    <AuthLayout>
      <div className='station-auth-card ticket-booth-card w-full p-6 sm:p-8 backdrop-blur-xl'>
        {/* Ticket Counter Header (售票台 / きっぷうりば) */}
        <div className='mb-6 border-b border-border/60 pb-5'>
          <div className='flex items-start justify-between gap-3'>
            <div>
              <div className='flex items-center gap-2 mb-1'>
                <span className='inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'>
                  <span className='h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse' />
                  窗口开放中 · 発券所
                </span>
                <span className='text-xs text-muted-foreground tracking-widest uppercase'>
                  TICKET BOOTH
                </span>
              </div>
              <h2 className='text-2xl font-bold tracking-tight text-foreground font-serif'>
                {t('Ticket Counter')}
              </h2>
              <p className='text-[11px] text-muted-foreground tracking-widest font-mono mt-0.5'>
                TICKET COUNTER · 乘车券办理
              </p>
            </div>

            {/* Ticket Stamp silhouette */}
            <div className='hidden sm:flex flex-col items-center justify-center border-2 border-dashed border-primary/40 rounded-lg px-2.5 py-1 text-center bg-primary/5 text-primary' aria-hidden='true'>
              <span className='text-[9px] font-mono tracking-widest uppercase'>VALIDATED</span>
              <span className='text-[10px] font-serif font-bold'>刻の終着駅</span>
              <span className='text-[8px] font-mono opacity-80'>№ 018-TKT</span>
            </div>
          </div>

          <p className='mt-2.5 text-xs text-muted-foreground/90 font-serif italic'>
            「请在此处登记，领取开往终着站的单程车票」
          </p>

          {/* Station Mode Switcher Tabs */}
          <div className='mt-3.5 grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1 text-xs border border-border/40'>
            <Link
              to='/sign-in'
              className='flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-muted-foreground hover:text-foreground hover:bg-background/50 transition-colors'
            >
              <span>{t('Board Train')}（{t('Sign in')}）</span>
            </Link>
            <div className='flex items-center justify-center gap-1.5 rounded-md bg-background px-3 py-1.5 font-medium text-primary shadow-xs'>
              <span className='h-1.5 w-1.5 rounded-full bg-primary' />
              <span>{t('Ticket Counter')}（{t('Buy Ticket')}）</span>
            </div>
          </div>
        </div>

        <SignUpForm />

        {/* Navigation back to station boarding bench (sign in) */}
        <div className='mt-5 border-t border-border/50 pt-4 text-center'>
          <p className='text-xs text-muted-foreground'>
            {t('Already have a ticket?')}{' '}
            <Link
              to='/sign-in'
              className='font-medium text-primary hover:underline ml-1'
            >
              {t('Go to Bench to Board')} ({t('Board Train')}) →
            </Link>
          </p>
        </div>

        <TermsFooter
          variant='sign-up'
          status={status}
          className='text-center pt-4'
        />
      </div>
    </AuthLayout>
  )
}
