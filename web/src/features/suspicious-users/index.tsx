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
import type { ColumnDef } from '@tanstack/react-table'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TimestampCell } from '@/components/activity-time-cell'
import { DataTablePage, useDataTable } from '@/components/data-table'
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
import { CompactDateTimeRangePicker } from '@/features/usage-logs/components/compact-date-time-range-picker'
import { useTableUrlState } from '@/hooks/use-table-url-state'
import { createServerError } from '@/lib/server-error-message'

import { getSuspiciousUsers } from './api'
import { BrowserReviewDialog } from './components/browser-review-dialog'
import { SuspiciousUserCard } from './components/suspicious-user-card'
import type { RiskSeverity, SuspiciousUser } from './types'

const columns: ColumnDef<SuspiciousUser>[] = [{ accessorKey: 'user_id' }]

const route = getRouteApi('/_authenticated/suspicious-users/')

export function SuspiciousUsers() {
  const { t } = useTranslation()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const [filters, setFilters] = useState({
    cycle: search.cycle ?? '',
    start_timestamp: search.start_timestamp,
    end_timestamp: search.end_timestamp,
    username: search.username ?? '',
    ip: search.ip ?? '',
    severity: search.severity ?? '',
  })

  useEffect(() => {
    setFilters({
      cycle: search.cycle ?? '',
      start_timestamp: search.start_timestamp,
      end_timestamp: search.end_timestamp,
      username: search.username ?? '',
      ip: search.ip ?? '',
      severity: search.severity ?? '',
    })
  }, [
    search.cycle,
    search.start_timestamp,
    search.end_timestamp,
    search.ip,
    search.severity,
    search.username,
  ])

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
      search.start_timestamp,
      search.end_timestamp,
      search.username,
      search.ip,
      search.severity,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: async () => {
      const result = await getSuspiciousUsers({
        include_ip: true,
        cycle:
          search.start_timestamp !== undefined ||
          search.end_timestamp !== undefined
            ? undefined
            : search.cycle,
        start_timestamp: search.start_timestamp,
        end_timestamp: search.end_timestamp,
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

  const { table } = useDataTable({
    data: query.data?.items ?? [],
    columns,
    pagination,
    onPaginationChange,
    manualPagination: true,
    totalCount: query.data?.total ?? 0,
    ensurePageInRange,
  })

  const invalidRange =
    (filters.start_timestamp === undefined) !==
      (filters.end_timestamp === undefined) ||
    (filters.start_timestamp !== undefined &&
      filters.end_timestamp !== undefined &&
      filters.start_timestamp > filters.end_timestamp)

  const applyFilters = () => {
    if (invalidRange) return
    navigate({
      search: (previous) => ({
        ...previous,
        page: undefined,
        cycle:
          filters.start_timestamp !== undefined
            ? undefined
            : filters.cycle || undefined,
        start_timestamp: filters.start_timestamp,
        end_timestamp: filters.end_timestamp,
        username: filters.username.trim() || undefined,
        ip: filters.ip.trim() || undefined,
        severity: (filters.severity || undefined) as RiskSeverity | undefined,
      }),
    })
  }

  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>{t('Suspicious Users')}</SectionPageLayout.Title>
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
                  {t(
                    'Creation IP recording is disabled. API activity is analyzed separately.'
                  )}
                </AlertDescription>
              </Alert>
            ) : null}
            <Alert>
              <AlertDescription>
                {t(
                  'Scores are investigation clues. Peaks use log completion times; RPM 429 counts start after this update. Shared API IPs require three accounts; shared creation and STUN IPs require two.'
                )}{' '}
                {t(
                  'Score = sum of matched points, capped at 100. Low < 30, medium 30–59, high ≥ 60.'
                )}{' '}
                {t('Analysis results are cached for {{seconds}} seconds.', {
                  seconds: query.data?.cache_ttl_seconds ?? 60,
                })}
              </AlertDescription>
            </Alert>
            {query.data?.partial ? (
              <Alert variant='destructive'>
                <AlertDescription>
                  {t(
                    'Partial analysis: only the most recent {{count}} log records in the selected range were analyzed. Counts and shared-IP evidence may be incomplete.',
                    { count: query.data.log_limit }
                  )}
                </AlertDescription>
              </Alert>
            ) : null}
            {query.data ? (
              <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-xs'>
                <span>{t('Date Range')}:</span>
                <TimestampCell
                  timestamp={query.data.start_timestamp}
                  format='absolute'
                  justNowLabel={t('Just now')}
                />
                <span>→</span>
                <TimestampCell
                  timestamp={query.data.end_timestamp}
                  format='absolute'
                  justNowLabel={t('Just now')}
                />
              </div>
            ) : null}
            <DataTablePage
              enableCardView
              viewMode='card'
              cardGridClassName='grid grid-cols-1 gap-4'
              renderCard={(row) => <SuspiciousUserCard user={row.original} />}
              table={table}
              columns={columns}
              isLoading={query.isLoading}
              isFetching={query.isFetching}
              emptyTitle={t('No suspicious users found')}
              emptyDescription={t(
                'No creation or API activity risk rules matched in the selected range.'
              )}
              applyHeaderSize
              toolbar={
                <div className='flex flex-wrap items-end gap-2'>
                  <div className='grid min-w-0 gap-1'>
                    <span className='text-xs'>{t('Date Range')}</span>
                    <CompactDateTimeRangePicker
                      className='sm:w-auto'
                      start={
                        filters.start_timestamp === undefined
                          ? undefined
                          : new Date(filters.start_timestamp * 1000)
                      }
                      end={
                        filters.end_timestamp === undefined
                          ? undefined
                          : new Date(filters.end_timestamp * 1000)
                      }
                      onChange={(range) =>
                        setFilters((current) => ({
                          ...current,
                          cycle: '',
                          start_timestamp: range.start
                            ? Math.floor(range.start.getTime() / 1000)
                            : undefined,
                          end_timestamp: range.end
                            ? Math.floor(range.end.getTime() / 1000)
                            : undefined,
                        }))
                      }
                    />
                    {invalidRange ? (
                      <p role='alert' className='text-destructive text-xs'>
                        {t('Select a valid start and end time.')}
                      </p>
                    ) : null}
                  </div>
                  <Input
                    className='w-44'
                    value={filters.username}
                    placeholder={t('Exact username')}
                    aria-label={t('Exact username')}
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
                    aria-label={t('Exact IP address')}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        ip: event.target.value,
                      }))
                    }
                  />
                  <Select
                    items={[
                      { value: 'all', label: t('All risk levels') },
                      { value: 'low', label: t('Low') },
                      { value: 'medium', label: t('Medium') },
                      { value: 'high', label: t('High') },
                    ]}
                    value={filters.severity || 'all'}
                    onValueChange={(value) =>
                      setFilters((current) => ({
                        ...current,
                        severity: value === 'all' ? '' : (value ?? ''),
                      }))
                    }
                  >
                    <SelectTrigger
                      className='w-36'
                      aria-label={t('Risk level')}
                    >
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
                  <Button onClick={applyFilters} disabled={invalidRange}>
                    {t('Apply filters')}
                  </Button>
                </div>
              }
            />
          </div>
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
