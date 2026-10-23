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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { TicketCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export function RegistrationTicketGate(props: {
  onVerified: (expiresAt: number) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const verify = useMutation({
    mutationFn: async () => {
      const response = await api.post<{
        success: boolean
        message: string
        data: { expires_at: number }
      }>(
        '/api/registration-code/verify',
        { code: code.trim() },
        { skipAuthRefresh: true }
      )
      return requireServerSuccess(response.data).data
    },
    onSuccess: (data) => props.onVerified(data.expires_at),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['status'] })
    },
  })

  return (
    <form
      className='bg-muted/30 grid gap-4 rounded-xl border border-dashed p-5'
      onSubmit={(event) => {
        event.preventDefault()
        if (code.trim() && !verify.isPending) verify.mutate()
      }}
    >
      <div className='flex items-center gap-3'>
        <TicketCheck className='text-primary size-8' aria-hidden='true' />
        <div>
          <h2 className='font-semibold'>
            {t('Check your registration ticket')}
          </h2>
          <p className='text-muted-foreground text-sm'>
            {t(
              'Verify your registration code to choose a registration method.'
            )}
          </p>
        </div>
      </div>
      <Label htmlFor='registration-code'>{t('Registration code')}</Label>
      <Input
        id='registration-code'
        value={code}
        onChange={(event) => setCode(event.target.value)}
        maxLength={64}
        autoComplete='off'
        required
        disabled={verify.isPending}
      />
      <Button type='submit' disabled={!code.trim() || verify.isPending}>
        {verify.isPending ? t('Checking Ticket...') : t('Verify ticket')}
      </Button>
      {verify.isError && (
        <p role='alert' className='text-destructive text-sm'>
          {t('Ticket verification failed. Check your code and try again.')}
        </p>
      )}
    </form>
  )
}
