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
import { isAxiosError } from 'axios'
import { PawPrint } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

import { feedKuro, getKuroFeedQuota } from '../api'

export function FeedKuroButton(props: { onSuccess?: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [quota, setQuota] = useState<number | null>(null)

  const preview = useMutation({
    mutationFn: async () => {
      const res = await getKuroFeedQuota()
      if (!res.success || !res.data || !Number.isSafeInteger(res.data.quota)) {
        throw createServerError(res, t('Failed to load balance'))
      }
      return res.data.quota
    },
    onSuccess: setQuota,
  })

  const feeding = useMutation({
    mutationFn: async (amount: number) => {
      const res = await feedKuro(amount)
      if (!res.success) throw createServerError(res, t('Failed to feed Kuro'))
    },
    onSuccess: () => {
      setQuota(null)
      toast.success(t('Kuro has received your gift'))
      void queryClient.invalidateQueries({ queryKey: ['checkin-status'] })
      props.onSuccess?.()
    },
    onError: (error) => {
      if (
        isAxiosError(error) &&
        error.response?.data?.code === 'QUOTA_CHANGED'
      ) {
        setQuota(null)
        toast.error(
          t('Your balance has changed. Please review it and confirm again.')
        )
      } else {
        handleServerError(error, t('Failed to feed Kuro'))
      }
    },
  })

  return (
    <>
      <Button
        variant='outline'
        size='sm'
        className='h-8 gap-1.5 rounded-full text-xs'
        disabled={preview.isPending || feeding.isPending}
        onClick={() => preview.mutate()}
      >
        <PawPrint className='size-3.5' aria-hidden='true' />
        {t('Feed Kuro')}
      </Button>
      <ConfirmDialog
        open={quota !== null}
        onOpenChange={(open) => {
          if (!open && !feeding.isPending) setQuota(null)
        }}
        title={
          <span className='flex items-center gap-2'>
            <PawPrint className='size-5' aria-hidden='true' />
            {t('Feed Kuro')}
          </span>
        }
        desc={
          <div className='space-y-4'>
            <blockquote className='text-foreground leading-relaxed whitespace-pre-line'>
              {t(
                '…Did you save this just for me?\nI-I may not know how to repay you… but Kuro will treasure this kindness.\nThank you… you worked hard today, too.'
              )}
            </blockquote>
            <p className='text-foreground font-medium'>
              {t('Remaining quota to give: {{amount}}', {
                amount: formatQuotaWithCurrency(Math.max(0, quota ?? 0), {
                  abbreviate: false,
                  digitsLarge: 8,
                  digitsSmall: 8,
                }),
              })}
            </p>
            <p className='text-destructive text-xs'>
              {t(
                'Confirming clears your remaining quota, grants no rewards, and cannot be undone.'
              )}
            </p>
          </div>
        }
        cancelBtnText={t('Keep it for now')}
        confirmText={
          feeding.isPending
            ? t('Loading...')
            : t('Confirm feeding and clear quota')
        }
        destructive
        isLoading={feeding.isPending}
        disabled={quota === null || quota <= 0}
        handleConfirm={() => {
          if (quota !== null && quota > 0 && !feeding.isPending) {
            feeding.mutate(quota)
          }
        }}
      />
    </>
  )
}
