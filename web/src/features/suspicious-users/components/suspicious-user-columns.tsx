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
import { Link } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'

import { ActivityTimeCell } from '@/components/activity-time-cell'
import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import { TableId } from '@/components/table-id'
import { Button } from '@/components/ui/button'

import type { SuspiciousUser } from '../types'

const severityVariant = {
  low: 'warning',
  medium: 'amber',
  high: 'danger',
} as const

const severityLabelKey = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
} as const

export function useSuspiciousUserColumns(
  onViewRelatedIPs: (user: SuspiciousUser) => void
): ColumnDef<SuspiciousUser>[] {
  const { t } = useTranslation()
  return [
    {
      accessorKey: 'user_id',
      header: t('User ID'),
      cell: ({ row }) => <TableId value={row.original.user_id} />,
      size: 90,
    },
    {
      accessorKey: 'username',
      header: t('Username'),
      size: 180,
      meta: { mobileTitle: true },
    },
    {
      accessorKey: 'user_status',
      header: t('Status'),
      cell: ({ row }) => (
        <StatusBadge
          label={t(row.original.user_status === 1 ? 'Enabled' : 'Disabled')}
          variant={row.original.user_status === 1 ? 'success' : 'neutral'}
          copyable={false}
        />
      ),
      size: 110,
    },
    {
      accessorKey: 'user_group',
      header: t('User Group'),
      cell: ({ row }) => <GroupBadge group={row.original.user_group} />,
      size: 130,
    },
    {
      accessorKey: 'severity',
      header: t('Risk level'),
      cell: ({ row }) => (
        <StatusBadge
          label={t(severityLabelKey[row.original.severity])}
          variant={severityVariant[row.original.severity]}
          copyable={false}
        />
      ),
      size: 110,
    },
    {
      id: 'related_ip_count',
      header: t('Related IPs'),
      cell: ({ row }) => row.original.related_ips.length,
      size: 110,
    },
    {
      id: 'max_users_per_ip',
      header: t('Max users per IP'),
      cell: ({ row }) =>
        Math.max(
          ...row.original.related_ips.map((item) => item.distinct_user_count)
        ),
      size: 140,
    },
    {
      accessorKey: 'token_count',
      header: t('Keys created in cycle'),
      size: 150,
    },
    {
      id: 'creation_time',
      header: t('Creation time range'),
      cell: ({ row }) => (
        <ActivityTimeCell
          createdAt={row.original.first_created_at}
          lastAt={row.original.last_created_at}
          lastLabel={t('Latest')}
          format='absolute'
        />
      ),
      size: 250,
    },
    {
      id: 'actions',
      header: t('Actions'),
      cell: ({ row }) => (
        <div className='flex gap-1'>
          <Button
            size='sm'
            variant='outline'
            onClick={() => onViewRelatedIPs(row.original)}
          >
            {t('View related IPs')}
          </Button>
          <Button
            size='sm'
            variant='ghost'
            render={
              <Link to='/users' search={{ filter: row.original.username }} />
            }
          >
            {t('Manage user')}
          </Button>
        </div>
      ),
      meta: { pinned: 'right' as const },
    },
  ]
}
