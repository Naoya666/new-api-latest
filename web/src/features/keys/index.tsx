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
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { createServerError } from '@/lib/server-error-message'

import { getApiKeyLifecycle } from './api'
import { ApiKeysDialogs } from './components/api-keys-dialogs'
import { ApiKeysPrimaryButtons } from './components/api-keys-primary-buttons'
import { ApiKeysProvider } from './components/api-keys-provider'
import { ApiKeysTable } from './components/api-keys-table'

export function ApiKeys() {
  const { t } = useTranslation()
  const lifecycleQuery = useQuery({
    queryKey: ['api-key-lifecycle'],
    queryFn: async () => {
      const result = await getApiKeyLifecycle()
      if (!result.success || !result.data) {
        throw createServerError(result, t('Failed to load API key lifecycle'))
      }
      return result.data
    },
  })
  const lifecycle = lifecycleQuery.data
  return (
    <ApiKeysProvider>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>{t('API Keys')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <ApiKeysPrimaryButtons />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          {lifecycle?.enabled ? (
            <Alert className='mb-3'>
              <AlertDescription>
                {t(
                  'API keys expire every day at {{time}} (Beijing time). The next expiration is {{next}}. You can create multiple keys, and must create new keys after expiration.',
                  {
                    time: lifecycle.expiration_time,
                    next: new Date(
                      lifecycle.next_expiration_time * 1000
                    ).toLocaleString(undefined, {
                      timeZone: lifecycle.timezone,
                    }),
                  }
                )}
              </AlertDescription>
            </Alert>
          ) : null}
          <ApiKeysTable />
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <ApiKeysDialogs />
    </ApiKeysProvider>
  )
}
