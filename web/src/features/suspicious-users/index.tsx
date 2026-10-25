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
import { getRouteApi } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useTableUrlState } from '@/hooks/use-table-url-state'
import { createServerError } from '@/lib/server-error-message'

import { getSuspiciousUsers } from './api'
import { BrowserReviewDialog } from './components/browser-review-dialog'
import { useSuspiciousUserColumns } from './components/suspicious-user-columns'
import type { RiskSeverity, SuspiciousUser } from './types'

const route = getRouteApi('/_authenticated/suspicious-users/')

export function SuspiciousUsers() {
  const { t } = useTranslation()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const [selectedUser, setSelectedUser] = useState<SuspiciousUser | null>(null)
  const [filters, setFilters] = useState({
    cycle: search.cycle ?? '',
    username: search.username ?? '',
    ip: search.ip ?? '',
    severity: search.severity ?? '',
  })

  useEffect(() => {
    setFilters({
      cycle: search.cycle ?? '',
      username: search.username ?? '',
      ip: search.ip ?? '',
      severity: search.severity ?? '',
    })
  }, [search.cycle, search.ip, search.severity, search.username])

  const { pagination, onPaginationChange, ensurePageInRange } =
    useTableUrlState({
      search,
      navigate,
      pagination: { defaultPage: 1, defaultPageSize: 20 },
      globalFilter: { enabled: false },
    })

  const query = useQuery({
    queryKey: [
      'suspicious-users',
      search.cycle,
      search.username,
      search.ip,
      search.severity,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: async () => {
      const result = await getSuspiciousUsers({
        cycle: search.cycle,
        username: search.username,
        ip: search.ip,
        severity: search.severity,
        page: pagination.pageIndex + 1,
        page_size: pagination.pageSize,
      })
      if (!result.success || !result.data) {
        throw createServerError(result, t('Failed to load suspicious users'))
      }
      return result.data
    },
    placeholderData: (previousData) => previousData,
  })

  const detailQuery = useQuery({
    queryKey: [
      'suspicious-user-ips',
      selectedUser?.user_id,
      selectedUser?.username,
      search.cycle,
    ],
    enabled: selectedUser != null,
    queryFn: async () => {
      const result = await getSuspiciousUsers({
        cycle: search.cycle,
        username: selectedUser?.username,
        page: 1,
        page_size: 1,
        include_ip: true,
      })
      if (!result.success || !result.data) {
        throw createServerError(result, t('Failed to load related IPs'))
      }
      return result.data.items[0]
    },
  })

  const columns = useSuspiciousUserColumns(setSelectedUser)
  const { table } = useDataTable({
    data: query.data?.items ?? [],
    columns,
    pagination,
    onPaginationChange,
    manualPagination: true,
    totalCount: query.data?.total ?? 0,
    ensurePageInRange,
  })

  const applyFilters = () => {
    navigate({
      search: (previous) => ({
        ...previous,
        page: undefined,
        cycle: filters.cycle || undefined,
        username: filters.username.trim() || undefined,
        ip: filters.ip.trim() || undefined,
        severity: (filters.severity || undefined) as RiskSeverity | undefined,
      }),
    })
  }

  return (
    <>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>
          {t('Suspicious Users')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <BrowserReviewDialog />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          {query.isError ? (
            <ErrorState
              title={t('Failed to load suspicious users')}
              description={query.error.message}
              onRetry={() => query.refetch()}
            />
          ) : (
            <div className='flex h-full min-h-0 flex-col gap-3'>
              {query.data && !query.data.collection_enabled ? (
                <Alert>
                  <AlertDescription>
                    {query.data.total > 0
                      ? t(
                          'Creation IP recording is disabled. New data is not being collected, but historical records remain available.'
                        )
                      : t(
                          'Creation IP recording is disabled and this cycle has no recorded data.'
                        )}
                  </AlertDescription>
                </Alert>
              ) : null}
              <DataTablePage
                table={table}
                columns={columns}
                isLoading={query.isLoading}
                isFetching={query.isFetching}
                emptyTitle={t('No suspicious users found')}
                emptyDescription={t(
                  'No shared creation IP was used by multiple users in this key cycle.'
                )}
                applyHeaderSize
                toolbar={
                  <div className='flex flex-wrap items-end gap-2'>
                    <label className='grid gap-1 text-xs'>
                      <span>{t('Key cycle')}</span>
                      <Input
                        type='date'
                        value={filters.cycle}
                        onChange={(event) =>
                          setFilters((current) => ({
                            ...current,
                            cycle: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <Input
                      className='w-44'
                      value={filters.username}
                      placeholder={t('Exact username')}
                      onChange={(event) =>
                        setFilters((current) => ({
                          ...current,
                          username: event.target.value,
                        }))
                      }
                    />
                    <Input
                      className='w-48'
                      value={filters.ip}
                      placeholder={t('Exact IP address')}
                      onChange={(event) =>
                        setFilters((current) => ({
                          ...current,
                          ip: event.target.value,
                        }))
                      }
                    />
                    <Select
                      value={filters.severity || 'all'}
                      onValueChange={(value) =>
                        setFilters((current) => ({
                          ...current,
                          severity: value === 'all' ? '' : (value ?? ''),
                        }))
                      }
                    >
                      <SelectTrigger className='w-36'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='all'>
                          {t('All risk levels')}
                        </SelectItem>
                        <SelectItem value='low'>{t('Low')}</SelectItem>
                        <SelectItem value='medium'>{t('Medium')}</SelectItem>
                        <SelectItem value='high'>{t('High')}</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button onClick={applyFilters}>{t('Apply filters')}</Button>
                  </div>
                }
              />
            </div>
          )}
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <Dialog
        open={selectedUser != null}
        onOpenChange={(open) => !open && setSelectedUser(null)}
        title={t('Related creation IPs')}
        description={t(
          'Shared networks can cause multiple legitimate users to have the same IP. A suspicious record is not proof of a violation.'
        )}
      >
        <div className='space-y-3'>
          {detailQuery.isLoading ? (
            <div className='text-muted-foreground text-sm'>
              {t('Loading...')}
            </div>
          ) : null}
          {detailQuery.isError ? (
            <div className='text-destructive text-sm'>
              {t('Failed to load related IPs')}
            </div>
          ) : null}
          {detailQuery.data?.related_ips.map((item) => (
            <div key={item.ip} className='rounded-lg border p-3 text-sm'>
              <div className='font-mono'>{item.ip}</div>
              <div className='text-muted-foreground mt-1'>
                {t(
                  '{{users}} users · {{userKeys}} keys for this user · {{totalKeys}} keys total',
                  {
                    users: item.distinct_user_count,
                    userKeys: item.user_token_count,
                    totalKeys: item.total_token_count,
                  }
                )}
              </div>
            </div>
          ))}
        </div>
      </Dialog>
    </>
  )
}
