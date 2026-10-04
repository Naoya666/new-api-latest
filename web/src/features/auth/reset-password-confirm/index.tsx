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
import { useNavigate } from '@tanstack/react-router'
import { CheckIcon, CopyIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCountdown } from '@/hooks/use-countdown'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'
import { createServerError } from '@/lib/server-error-message'

import { AuthLayout } from '../auth-layout'

export type ResetPasswordSearchParams = {
  email?: string
  token?: string
}

type ResetPasswordConfirmProps = ResetPasswordSearchParams

export function ResetPasswordConfirm({
  email,
  token,
}: ResetPasswordConfirmProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const {
    secondsLeft,
    isActive,
    start: startCountdown,
  } = useCountdown({ initialSeconds: 30 })

  const isValidResetLink = Boolean(email && token)

  async function handleSubmit() {
    if (!isValidResetLink || !email || !token) {
      toast.error(t('Invalid reset link, please request a new password reset'))
      return
    }

    startCountdown()
    setLoading(true)
    try {
      const res = await api.post('/api/user/reset', { email, token }, {
        skipBusinessError: true,
      } as Record<string, unknown>)

      if (res?.data?.success) {
        const password = res.data.data
        setNewPassword(password)
        const copySuccess = await copyToClipboard(password)
        if (copySuccess) {
          toast.success(
            t('Password reset and copied to clipboard: {{password}}', {
              password,
            })
          )
        } else {
          toast.success(t('Password reset: {{password}}', { password }))
        }
      } else {
        handleServerError(createServerError(res.data, t('Request failed')))
      }
    } catch (error) {
      handleServerError(AuthOperationError.from(error))
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    if (!newPassword) return

    const copySuccess = await copyToClipboard(newPassword)
    if (copySuccess) {
      setCopied(true)
      toast.success(
        t('Password copied to clipboard: {{password}}', {
          password: newPassword,
        })
      )
      setTimeout(() => setCopied(false), 2000)
    }
  }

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
                  CONFIRM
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
            {newPassword
              ? '信笺中的重置凭证已成功开启，请妥善保管你的新密码。'
              : '正在解封来自梦之寝所的信笺凭证，请核对信息并确认重置密码。'}
          </p>
        </div>

        <div className='space-y-4'>
          {!isValidResetLink && (
            <Alert variant='destructive'>
              <AlertDescription>
                {t('Invalid reset link, please request a new password reset.')}
              </AlertDescription>
            </Alert>
          )}

          <div className='space-y-2'>
            <Label htmlFor='email'>{t('Email')}</Label>
            <Input
              id='email'
              type='email'
              value={email || ''}
              disabled
              placeholder={t('Waiting for email...')}
            />
          </div>

          {newPassword && (
            <div className='space-y-2'>
              <Label htmlFor='password'>{t('New password')}</Label>
              <div className='flex gap-2'>
                <Input
                  id='password'
                  value={newPassword}
                  disabled
                  className='font-mono'
                />
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  onClick={handleCopy}
                >
                  {copied ? (
                    <CheckIcon className='h-4 w-4' />
                  ) : (
                    <CopyIcon className='h-4 w-4' />
                  )}
                </Button>
              </div>
              <p className='text-muted-foreground text-xs'>
                {t('Password has been copied to clipboard')}
              </p>
            </div>
          )}

          <Button
            className='w-full justify-center gap-2 font-medium'
            onClick={
              newPassword
                ? () => navigate({ to: '/sign-in', replace: true })
                : handleSubmit
            }
            disabled={
              newPassword ? false : loading || isActive || !isValidResetLink
            }
          >
            {newPassword && `${t('Go to Bench to Board')} (${t('Board Train')})`}
            {!newPassword &&
              isActive &&
              t('auth.resetPasswordConfirm.retry', {
                seconds: secondsLeft,
              })}
            {!newPassword &&
              !isActive &&
              t('auth.resetPasswordConfirm.confirm')}
          </Button>

          {!newPassword && (
            <Button
              variant='link'
              className='w-full text-xs text-muted-foreground'
              onClick={() => navigate({ to: '/sign-in', replace: true })}
            >
              ← {t('Go to Bench to Board')}
            </Button>
          )}
        </div>
      </div>
    </AuthLayout>
  )
}
