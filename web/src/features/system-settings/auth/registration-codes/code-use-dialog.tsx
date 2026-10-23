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
import { getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePagination, StaticDataTable } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'

import { getRegistrationCodeUses, type RegistrationCode } from './api'

export function CodeUseDialog(props: {
  code: RegistrationCode
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 })
  const query = useQuery({
    queryKey: ['registration-code-uses', props.code.id, pagination],
    queryFn: () =>
      getRegistrationCodeUses(
        props.code.id,
        pagination.pageIndex + 1,
        pagination.pageSize
      ),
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Registration code usage')}
    >
      {query.isPending && <LoadingState />}
      {query.isError && <ErrorState onRetry={() => void query.refetch()} />}
      {query.isSuccess && (
        <div className='space-y-4'>
          <StaticDataTable
            data={query.data.items}
            getRowKey={(item) => item.id}
            columns={[
              {
                id: 'user_id',
                header: t('User ID'),
                cell: (item) => item.user_id,
              },
              {
                id: 'username',
                header: t('Username'),
                cell: (item) => item.username,
              },
              {
                id: 'created_at',
                header: t('Registration time'),
                cell: (item) =>
                  new Date(item.created_at * 1000).toLocaleString(),
              },
            ]}
          />
          <DataTablePagination table={table} />
        </div>
      )}
    </Dialog>
  )
}
