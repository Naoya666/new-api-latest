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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'

import { getIPInfo } from '../api'

export function IPEvidence(props: {
  ip: string
  maskedIP: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const [lookup, setLookup] = useState(false)
  const query = useQuery({
    queryKey: ['risk-ip-info', props.ip],
    queryFn: () => getIPInfo(props.ip),
    enabled: lookup && !!props.ip,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    meta: { errorToast: false },
  })

  return (
    <li className='min-w-0 space-y-1 rounded-md border p-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='font-mono break-all'>
          {props.ip || props.maskedIP}
        </span>
        {props.ip ? <CopyButton value={props.ip} className='size-7' /> : null}
        <span className='text-muted-foreground text-xs'>{props.children}</span>
        {props.ip && !lookup ? (
          <Button variant='ghost' size='sm' onClick={() => setLookup(true)}>
            {t('Look up network')}
          </Button>
        ) : null}
      </div>
      {lookup && query.isPending ? (
        <p role='status'>{t('Loading...')}</p>
      ) : null}
      {lookup && query.isError ? (
        <ErrorState
          className='min-h-0 p-2'
          title={t('IP lookup unavailable')}
          onRetry={() => query.refetch()}
        />
      ) : null}
      {lookup && query.data ? (
        <p className='text-muted-foreground text-xs break-words'>
          {[query.data.country, query.data.region, query.data.city]
            .filter(Boolean)
            .join(' · ')}
          {' · '}AS{query.data.connection.asn}
          {' · '}
          {query.data.connection.org || query.data.connection.isp}
        </p>
      ) : null}
    </li>
  )
}
