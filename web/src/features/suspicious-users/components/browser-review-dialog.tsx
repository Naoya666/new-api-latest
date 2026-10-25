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
import type { ColumnDef } from '@tanstack/react-table'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TimestampCell } from '@/components/activity-time-cell'
import { DataTablePage, useDataTable } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

interface BrowserReviewRow {
  browser_ref: string
  user_id: number
  related_count?: number
  cookie_issuance_count?: number
  event_count?: number
  first_seen?: number
  last_seen?: number
  id?: number
  created_at?: number
  action?: string
  token_id?: number
  returned?: boolean
  ip?: string
  user_agent?: string
}

interface BrowserReviewData {
  items: BrowserReviewRow[]
  total: number
  collection_enabled?: boolean
}

type Selection = { browser_ref: string } | { user_id: number }

export function BrowserReviewDialog() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [direction, setDirection] = useState<'browser' | 'user'>('browser')
  const [selection, setSelection] = useState<Selection | null>(null)

  return (
    <>
      <Button variant='outline' onClick={() => setOpen(true)}>
        {t('Cookie review')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('Cookie review')}
        description={t(
          'Browser associations are investigation clues, not proof of a shared identity or cookie deletion. Records cover the last 30 days.'
        )}
        contentClassName='sm:max-w-5xl'
      >
        <div className='mb-3 flex flex-wrap gap-2'>
          <Button
            variant={direction === 'browser' ? 'default' : 'outline'}
            onClick={() => {
              setDirection('browser')
              setSelection(null)
            }}
          >
            {t('Multiple accounts per browser')}
          </Button>
          <Button
            variant={direction === 'user' ? 'default' : 'outline'}
            onClick={() => {
              setDirection('user')
              setSelection(null)
            }}
          >
            {t('Multiple browsers per account')}
          </Button>
          {selection ? (
            <Button variant='ghost' onClick={() => setSelection(null)}>
              {t('Back')}
            </Button>
          ) : null}
        </div>
        {open ? (
          <BrowserReviewTable
            key={`${direction}:${JSON.stringify(selection)}`}
            direction={direction}
            selection={selection}
            onSelect={setSelection}
          />
        ) : null}
      </Dialog>
    </>
  )
}

function BrowserReviewTable(props: {
  direction: 'browser' | 'user'
  selection: Selection | null
  onSelect: (selection: Selection) => void
}) {
  const { t } = useTranslation()
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 })
  const query = useQuery({
    queryKey: ['browser-review', props.direction, props.selection, pagination],
    queryFn: async (): Promise<BrowserReviewData> => {
      const response = await api.get('/api/risk/browser-review', {
        params: {
          direction: props.direction,
          ...props.selection,
          page: pagination.pageIndex + 1,
          page_size: pagination.pageSize,
        },
      })
      const result = requireServerSuccess(response.data)
      return result.data as BrowserReviewData
    },
  })
  const identityColumns: ColumnDef<BrowserReviewRow>[] = [
    {
      accessorKey: 'browser_ref',
      header: t('Browser reference'),
      cell: ({ row }) => (
        <span className='font-mono break-all'>{row.original.browser_ref}</span>
      ),
    },
    { accessorKey: 'user_id', header: t('User ID') },
  ]
  let columns: ColumnDef<BrowserReviewRow>[]
  if (props.selection) {
    columns = [
      ...identityColumns,
      {
        accessorKey: 'created_at',
        header: t('Time'),
        cell: ({ row }) => (
          <TimestampCell
            timestamp={row.original.created_at ?? 0}
            format='absolute'
            justNowLabel={t('Just now')}
          />
        ),
      },
      {
        accessorKey: 'action',
        header: t('Action'),
        cell: ({ row }) =>
          row.original.action === 'login' ? t('Login') : t('Create API key'),
      },
      {
        accessorKey: 'token_id',
        header: t('Key ID'),
        cell: ({ row }) => row.original.token_id || '—',
      },
      {
        accessorKey: 'returned',
        header: t('Cookie returned'),
        cell: ({ row }) => (row.original.returned ? t('Yes') : t('No')),
      },
      { accessorKey: 'ip', header: t('IP address') },
      { accessorKey: 'user_agent', header: 'User-Agent' },
    ]
  } else {
    columns = [
      identityColumns[props.direction === 'browser' ? 0 : 1],
      {
        accessorKey: 'related_count',
        header:
          props.direction === 'browser'
            ? t('Associated accounts')
            : t('Associated browsers'),
      },
      ...(props.direction === 'user'
        ? [
            {
              accessorKey: 'cookie_issuance_count',
              header: t('New cookie issuances'),
            },
          ]
        : []),
      { accessorKey: 'event_count', header: t('Events') },
      {
        accessorKey: 'first_seen',
        header: t('First seen'),
        cell: ({ row }) => (
          <TimestampCell
            timestamp={row.original.first_seen ?? 0}
            format='absolute'
            justNowLabel={t('Just now')}
          />
        ),
      },
      {
        accessorKey: 'last_seen',
        header: t('Last seen'),
        cell: ({ row }) => (
          <TimestampCell
            timestamp={row.original.last_seen ?? 0}
            format='absolute'
            justNowLabel={t('Just now')}
          />
        ),
      },
      {
        id: 'actions',
        header: t('Actions'),
        cell: ({ row }) => (
          <Button
            variant='outline'
            size='sm'
            onClick={() =>
              props.onSelect(
                props.direction === 'browser'
                  ? { browser_ref: row.original.browser_ref }
                  : { user_id: row.original.user_id }
              )
            }
          >
            {t('View evidence')}
          </Button>
        ),
      },
    ]
  }
  const { table } = useDataTable({
    data: query.data?.items ?? [],
    columns,
    pagination,
    onPaginationChange: setPagination,
    manualPagination: true,
    totalCount: query.data?.total ?? 0,
    enableSorting: false,
  })

  if (query.isError) {
    return (
      <ErrorState
        title={t('Failed to load browser review')}
        onRetry={() => query.refetch()}
      />
    )
  }

  return (
    <div className='space-y-3'>
      {query.data?.collection_enabled === false ? (
        <Alert>
          <AlertDescription>
            {t(
              'Cookie collection is disabled. Historical records remain available within the retention period.'
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      <p className='text-muted-foreground text-sm'>
        {t(
          'Only identifiers returned by the browser enter association counts. Shared devices, multiple devices and privacy settings can explain associations.'
        )}
      </p>
      {props.direction === 'user' && !props.selection ? (
        <p className='text-muted-foreground text-sm'>
          {t(
            'Lists accounts with at least two confirmed browser identifiers or three new cookie issuances in 30 days. New issuances can also result from cookie blocking or expiry.'
          )}
        </p>
      ) : null}
      {props.selection ? (
        <p className='font-mono text-sm break-all'>
          {'browser_ref' in props.selection
            ? props.selection.browser_ref
            : `${t('User ID')}: ${props.selection.user_id}`}
        </p>
      ) : null}
      <DataTablePage
        table={table}
        columns={columns}
        isLoading={query.isLoading}
        isFetching={query.isFetching}
        emptyTitle={t('No browser associations found')}
      />
    </div>
  )
}
