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
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const createLifecycleSchema = (t: (key: string) => string) =>
  z.object({
    token_setting: z.object({
      periodic_expiration_enabled: z.boolean(),
      periodic_expiration_time: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, t('Time must use HH:mm format')),
      creation_ip_record_enabled: z.boolean(),
      stun_ip_record_enabled: z.boolean(),
      stun_servers: z.string().max(2048),
    }),
  })

type LifecycleFormValues = z.infer<ReturnType<typeof createLifecycleSchema>>
type LifecycleOptionValues = {
  'token_setting.periodic_expiration_enabled': boolean
  'token_setting.periodic_expiration_time': string
  'token_setting.stun_ip_record_enabled': boolean
  'token_setting.stun_servers': string
  'token_setting.creation_ip_record_enabled': boolean
}

function buildDefaults(values: LifecycleOptionValues): LifecycleFormValues {
  return {
    token_setting: {
      periodic_expiration_enabled:
        values['token_setting.periodic_expiration_enabled'],
      periodic_expiration_time:
        values['token_setting.periodic_expiration_time'],
      stun_ip_record_enabled: values['token_setting.stun_ip_record_enabled'],
      stun_servers: values['token_setting.stun_servers'],
      creation_ip_record_enabled:
        values['token_setting.creation_ip_record_enabled'],
    },
  }
}

function nextExpirationLabel(value: string): string {
  const [hour, minute] = value.split(':').map(Number)
  const now = new Date()
  const shanghaiNow = new Date(now.getTime() + 8 * 60 * 60 * 1000)
  const nextUTC = Date.UTC(
    shanghaiNow.getUTCFullYear(),
    shanghaiNow.getUTCMonth(),
    shanghaiNow.getUTCDate(),
    hour - 8,
    minute
  )
  const next = new Date(
    nextUTC <= now.getTime() ? nextUTC + 86_400_000 : nextUTC
  )
  return next.toLocaleString(undefined, { timeZone: 'Asia/Shanghai' })
}

export function ApiKeyLifecycleSection(props: {
  defaultValues: LifecycleOptionValues
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const lifecycleSchema = useMemo(() => createLifecycleSchema(t), [t])
  const form = useForm<LifecycleFormValues>({
    resolver: zodResolver(lifecycleSchema),
    mode: 'onChange',
    defaultValues: buildDefaults(props.defaultValues),
  })

  useEffect(() => {
    form.reset(buildDefaults(props.defaultValues))
  }, [form, props.defaultValues])

  const enabled = form.watch('token_setting.periodic_expiration_enabled')
  const expirationTime = form.watch('token_setting.periodic_expiration_time')

  const onSubmit = async (values: LifecycleFormValues) => {
    const normalized: LifecycleOptionValues = {
      'token_setting.periodic_expiration_enabled':
        values.token_setting.periodic_expiration_enabled,
      'token_setting.periodic_expiration_time':
        values.token_setting.periodic_expiration_time,
      'token_setting.stun_ip_record_enabled':
        values.token_setting.stun_ip_record_enabled,
      'token_setting.stun_servers': values.token_setting.stun_servers,
      'token_setting.creation_ip_record_enabled':
        values.token_setting.creation_ip_record_enabled,
    }
    for (const [key, value] of Object.entries(normalized)) {
      const typedKey = key as keyof LifecycleOptionValues
      if (value !== props.defaultValues[typedKey]) {
        await updateOption.mutateAsync({ key: typedKey, value })
      }
    }
  }

  return (
    <SettingsSection title={t('API Key Lifecycle')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
            saveLabel='Save API key lifecycle'
          />

          <FormField
            control={form.control}
            name='token_setting.periodic_expiration_enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Enable periodic API key expiration')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'All regular user API keys expire together at the configured time each day. Users can still create multiple API keys.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='token_setting.periodic_expiration_time'
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  {t('Daily expiration time (Beijing time)')}
                </FormLabel>
                <FormControl>
                  <Input type='time' step={60} disabled={!enabled} {...field} />
                </FormControl>
                <FormDescription>
                  {t('Timezone: Asia/Shanghai')}
                  {enabled &&
                  lifecycleSchema.safeParse(form.getValues()).success
                    ? ` · ${t('Next expiration: {{time}}', { time: nextExpirationLabel(expirationTime) })}`
                    : null}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='token_setting.creation_ip_record_enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Record API key creation IP')}</FormLabel>
                  <FormDescription>
                    {t(
                      'New API keys record the normalized client IP for administrator risk review. Existing history is retained when disabled.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='token_setting.stun_ip_record_enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Collect STUN IPs when creating API keys')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'Best-effort browser network probing for administrator review. Missing results never block API key creation.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          <FormField
            control={form.control}
            name='token_setting.stun_servers'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('STUN servers')}</FormLabel>
                <FormControl>
                  <Textarea {...field} rows={3} />
                </FormControl>
                <FormDescription>
                  {t(
                    'One stun:host:port URL per line, up to 8 servers. IPv4 and IPv6 availability depends on the network and browser.'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          {(enabled !==
            props.defaultValues['token_setting.periodic_expiration_enabled'] ||
            expirationTime !==
              props.defaultValues[
                'token_setting.periodic_expiration_time'
              ]) && (
            <Alert>
              <AlertDescription>
                {t(
                  'After saving, API keys created before the current effective boundary may expire immediately. Disabling periodic expiration does not restore expired keys.'
                )}
              </AlertDescription>
            </Alert>
          )}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
