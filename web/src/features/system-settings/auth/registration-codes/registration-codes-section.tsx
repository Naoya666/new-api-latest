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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import {
  DataTablePagination,
  StaticDataTable,
  StaticRowActions,
} from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { SettingsSection } from '../../components/settings-section'
import {
  deleteRegistrationCode,
  getRegistrationCodes,
  type RegistrationCode,
} from './api'
import { CodeFormDialog } from './code-form-dialog'
import { CodeUseDialog } from './code-use-dialog'

export function RegistrationCodesSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 })
  const [editing, setEditing] = useState<RegistrationCode | null | undefined>(
    undefined
  )
  const [deleting, setDeleting] = useState<RegistrationCode | null>(null)
  const [usage, setUsage] = useState<RegistrationCode | null>(null)
  const query = useQuery({
    queryKey: ['registration-codes', pagination, search],
    queryFn: () =>
      getRegistrationCodes(
        pagination.pageIndex + 1,
        pagination.pageSize,
        search
      ),
  })
  const remove = useMutation({
    mutationFn: deleteRegistrationCode,
    onSuccess: () => {
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ['registration-codes'] })
    },
  })
  const table = useReactTable({
    data: query.data?.items ?? [],
    columns: [],
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: query.data?.total ?? 0,
    state: { pagination },
    onPaginationChange: setPagination,
  })
  const now = Math.floor(Date.now() / 1000)

  return (
    <SettingsSection title={t('Registration codes')}>
      <p className='text-muted-foreground text-sm'>
        {t(
          'Shared codes limit new registrations across all methods. Only successful registrations consume a use.'
        )}
      </p>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <form
          className='flex min-w-0 gap-2'
          onSubmit={(event) => {
            event.preventDefault()
            setSearch(keyword.trim())
            setPagination((current) => ({ ...current, pageIndex: 0 }))
          }}
        >
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('Search by remark or registration code')}
            aria-label={t('Search by remark or registration code')}
          />
          <Button type='submit' variant='outline'>
            {t('Search')}
          </Button>
        </form>
        <Button onClick={() => setEditing(null)}>
          {t('Create registration codes')}
        </Button>
      </div>
      {query.isPending && <LoadingState />}
      {query.isError && <ErrorState onRetry={() => void query.refetch()} />}
      {query.isSuccess && (
        <>
          <StaticDataTable
            data={query.data.items}
            getRowKey={(item) => item.id}
            columns={[
              {
                id: 'remark',
                header: t('Remark'),
                cell: (item) => item.remark || '—',
              },
              {
                id: 'code',
                header: t('Registration code'),
                cell: (item) => (
                  <div className='flex items-center gap-2'>
                    <span className='font-mono'>••••••••</span>
                    <CopyButton value={item.code} />
                  </div>
                ),
              },
              {
                id: 'status',
                header: t('Status'),
                cell: (item) => {
                  if (!item.enabled) return t('Disabled')
                  if (item.expires_at && item.expires_at <= now) {
                    return t('Expired')
                  }
                  if (item.starts_at > now) return t('Not yet active')
                  if (item.used_count >= item.max_uses) return t('Exhausted')
                  return t('Enabled')
                },
              },
              {
                id: 'uses',
                header: t('Used / limit'),
                cell: (item) => `${item.used_count} / ${item.max_uses}`,
              },
              {
                id: 'starts_at',
                header: t('Starts at'),
                cell: (item) =>
                  item.starts_at
                    ? new Date(item.starts_at * 1000).toLocaleString()
                    : t('Immediately'),
              },
              {
                id: 'expires_at',
                header: t('Expires at'),
                cell: (item) =>
                  item.expires_at
                    ? new Date(item.expires_at * 1000).toLocaleString()
                    : t('Never expires'),
              },
              {
                id: 'created_at',
                header: t('Created at'),
                cell: (item) =>
                  new Date(item.created_at * 1000).toLocaleString(),
              },
              {
                id: 'actions',
                header: t('Actions'),
                cell: (item) => (
                  <div className='flex items-center gap-1'>
                    <Button
                      size='sm'
                      variant='ghost'
                      onClick={() => setUsage(item)}
                    >
                      {t('Usage records')}
                    </Button>
                    <StaticRowActions
                      editLabel={t('Edit')}
                      deleteLabel={t('Delete')}
                      menuLabel={t('Open menu')}
                      onEdit={() => setEditing(item)}
                      onDelete={() => setDeleting(item)}
                      deleteDisabled={item.used_count !== 0}
                    />
                  </div>
                ),
              },
            ]}
          />
          <DataTablePagination table={table} />
        </>
      )}
      {editing !== undefined && (
        <CodeFormDialog code={editing} onClose={() => setEditing(undefined)} />
      )}
      {usage && <CodeUseDialog code={usage} onClose={() => setUsage(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={t('Delete registration code')}
        desc={t('Delete this unused registration code? This cannot be undone.')}
        confirmText={t('Delete')}
        destructive
        isLoading={remove.isPending}
        handleConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
        }}
      />
    </SettingsSection>
  )
}
