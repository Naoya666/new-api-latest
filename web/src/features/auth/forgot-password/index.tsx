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

import { AuthLayout } from '../auth-layout'
import { ForgotPasswordForm } from './components/forgot-password-form'

export function ForgotPassword() {
  const { t } = useTranslation()
  return (
    <AuthLayout>
      <div className='station-auth-card letter-envelope-card w-full p-6 sm:p-8 backdrop-blur-xl'>
        {/* Envelope Header & Postage Stamp */}
        <div className='mb-6 border-b border-border/60 pb-5'>
          <div className='flex items-start justify-between gap-3'>
            <div>
              <div className='flex items-center gap-2 mb-1'>
                <span className='inline-flex items-center gap-1 rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary border border-primary/25'>
                  PAR AVION · 航空書簡
                </span>
                <span className='text-xs text-muted-foreground tracking-widest uppercase'>
                  LETTER
                </span>
              </div>
              <h2 className='text-2xl font-bold tracking-tight text-foreground font-serif'>
                {t('A Letter to the Future')}
              </h2>
              <p className='text-xs text-muted-foreground font-serif mt-1 flex items-center gap-1'>
                <span>寄信人：</span>
                <span className='font-medium text-primary'>{t('Postman of the Dream Dormitory')}</span>
              </p>
            </div>

            {/* Vintage Sakura Postage Stamp */}
            <div className='hidden sm:flex flex-col items-center justify-center border-2 border-dashed border-primary/45 rounded-md px-2 py-1 text-center bg-primary/10 text-primary shadow-xs' aria-hidden='true'>
              <div className='flex items-center gap-0.5 text-[8px] font-serif tracking-wider'>
                <span>🌸</span>
                <span>夢之寝所</span>
              </div>
              <span className='text-[10px] font-bold font-mono my-0.5'>80¥</span>
              <span className='text-[7px] font-mono opacity-75'>POSTMARK</span>
            </div>
          </div>

          <p className='mt-3 text-xs text-muted-foreground/90 font-serif leading-relaxed'>
            写下你最初登记的信箱地址，邮差将穿越时间的长廊，为你寻回遗失的车票与密码。
          </p>
        </div>

        <ForgotPasswordForm className='space-y-0' />

        {/* Back navigation */}
        <div className='mt-6 pt-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground'>
          <Link
            to='/sign-in'
            className='hover:text-primary transition-colors flex items-center gap-1 font-medium'
          >
            <span>← {t('Go to Bench to Board')}</span>
          </Link>
          <Link
            to='/sign-up'
            className='hover:text-primary transition-colors'
          >
            <span>{t('Go to Ticket Counter')} →</span>
          </Link>
        </div>
      </div>
    </AuthLayout>
  )
}
