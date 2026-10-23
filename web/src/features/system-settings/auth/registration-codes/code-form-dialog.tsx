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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { DateTimePicker } from '@/components/datetime-picker'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

import { saveRegistrationCode, type RegistrationCode } from './api'

export function CodeFormDialog(props: {
  code: RegistrationCode | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const schema = z
    .object({
      remark: z.string().max(255),
      enabled: z.boolean(),
      max_uses: z
        .number()
        .int()
        .min(Math.max(1, props.code?.used_count ?? 0))
        .max(1000000),
      starts_at: z.number().nonnegative(),
      expires_at: z.number().nonnegative(),
      count: z.number().int().min(1).max(100),
    })
    .refine((data) => !data.expires_at || data.expires_at > data.starts_at, {
      path: ['expires_at'],
      message: t('Expiration must be after the start time.'),
    })
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      remark: props.code?.remark ?? '',
      enabled: props.code?.enabled ?? true,
      max_uses: props.code?.max_uses ?? 100,
      starts_at: props.code?.starts_at ?? 0,
      expires_at:
        props.code?.expires_at ?? Math.floor(Date.now() / 1000) + 7 * 86400,
      count: 1,
    },
  })
  const save = useMutation({
    mutationFn: (data: z.infer<typeof schema>) =>
      saveRegistrationCode(data, props.code?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['registration-codes'] })
      props.onClose()
    },
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={
        props.code
          ? t('Edit registration code')
          : t('Create registration codes')
      }
      footer={
        <Button
          form='registration-code-form'
          type='submit'
          disabled={save.isPending}
        >
          {t('Save')}
        </Button>
      }
    >
      <Form {...form}>
        <form
          id='registration-code-form'
          className='grid gap-4'
          onSubmit={form.handleSubmit((data) => save.mutate(data))}
        >
          <FormField
            control={form.control}
            name='remark'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Remark')}</FormLabel>
                <FormControl>
                  <Input {...field} maxLength={255} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='max_uses'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Registration limit')}</FormLabel>
                <FormControl>
                  <Input
                    type='number'
                    min={Math.max(1, props.code?.used_count ?? 0)}
                    max={1000000}
                    {...field}
                    onChange={(event) =>
                      field.onChange(event.target.valueAsNumber)
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {!props.code && (
            <FormField
              control={form.control}
              name='count'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Number of codes')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={1}
                      max={100}
                      {...field}
                      onChange={(event) =>
                        field.onChange(event.target.valueAsNumber)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          <FormField
            control={form.control}
            name='starts_at'
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor='registration-code-start'>
                  {t('Starts at')}
                </FormLabel>
                <DateTimePicker
                  id='registration-code-start'
                  aria-label={t('Starts at')}
                  value={field.value ? new Date(field.value * 1000) : undefined}
                  onChange={(date) =>
                    field.onChange(date ? Math.floor(date.getTime() / 1000) : 0)
                  }
                  placeholder={t('Immediately')}
                />
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={() => field.onChange(0)}
                >
                  {t('Immediately')}
                </Button>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='expires_at'
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor='registration-code-expiry'>
                  {t('Expires at')}
                </FormLabel>
                <DateTimePicker
                  id='registration-code-expiry'
                  aria-label={t('Expires at')}
                  value={field.value ? new Date(field.value * 1000) : undefined}
                  onChange={(date) =>
                    field.onChange(date ? Math.floor(date.getTime() / 1000) : 0)
                  }
                  placeholder={t('Never expires')}
                />
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={() => field.onChange(0)}
                >
                  {t('Never expires')}
                </Button>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='enabled'
            render={({ field }) => (
              <FormItem className='flex items-center justify-between'>
                <FormLabel>{t('Enabled')}</FormLabel>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </FormItem>
            )}
          />
        </form>
      </Form>
    </Dialog>
  )
}
