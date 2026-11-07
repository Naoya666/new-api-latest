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
import { useTranslation } from 'react-i18next'

import { TimestampCell } from '@/components/activity-time-cell'
import { StaticDataTable } from '@/components/data-table'
import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'

import type { RiskDimension, SuspiciousUser } from '../types'
import { IPEvidence } from './ip-evidence'

export function SuspiciousUserCard(props: { user: SuspiciousUser }) {
  const { t } = useTranslation()
  const user = props.user
  const labels: Record<RiskDimension['key'], string> = {
    creation_users: t('Accounts sharing a creation IP'),
    stun_ipv4_users: t('Accounts sharing a STUN IPv4'),
    stun_ipv6_users: t('Accounts sharing a STUN IPv6'),
    ip_count: t('API source IPs'),
    peak_ips: t('60s IP peak'),
    shared_ips: t('Shared API IPs'),
    peak_requests: t('60s request peak'),
    rpm_rejects: t('new-api RPM 429'),
  }
  const levels = { low: t('Low'), medium: t('Medium'), high: t('High') }
  const variants = { low: 'warning', medium: 'amber', high: 'danger' } as const
  const metrics = [
    [t('Recorded requests'), user.request_count],
    [t('API source IPs'), user.ip_count],
    [t('Shared API IPs'), user.shared_ip_count],
    [t('60s IP peak'), user.peak_ips],
    [t('60s request peak'), user.peak_requests],
    [t('new-api RPM 429'), user.rpm_rejects],
    [
      t('Average successful latency'),
      user.successful_requests ? `${user.average_seconds.toFixed(1)} s` : '—',
    ],
    [
      t('IP recording coverage'),
      user.request_count
        ? `${Math.round((100 * user.ip_request_count) / user.request_count)}%`
        : '—',
    ],
  ]

  return (
    <article
      className='min-w-0 space-y-4 p-1'
      aria-label={`#${user.user_id} ${user.username}`}
    >
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <StatusBadge
            label={levels[user.severity]}
            variant={variants[user.severity]}
            copyable={false}
          />
          <h2 className='min-w-0 font-semibold break-all'>
            #{user.user_id} {user.username}
          </h2>
          <GroupBadge group={user.user_group} />
          {user.user_status !== 1 ? (
            <StatusBadge
              label={t('Disabled')}
              variant='neutral'
              copyable={false}
            />
          ) : null}
        </div>
        <div className='flex items-center gap-3'>
          <span
            className='font-mono text-lg font-semibold tabular-nums'
            aria-label={t('Risk score')}
          >
            {user.score}
            <span className='text-muted-foreground text-xs'> / 100</span>
          </span>
          <Button
            size='sm'
            variant='outline'
            render={<Link to='/users' search={{ filter: user.username }} />}
          >
            {t('Manage user')}
          </Button>
        </div>
      </div>
      <div className='flex flex-wrap gap-2'>
        {user.dimensions
          .filter((dimension) => dimension.points > 0)
          .map((dimension) => (
            <StatusBadge
              key={dimension.key}
              variant={variants[user.severity]}
              copyable={false}
              label={`${labels[dimension.key]} · ${dimension.value}`}
            />
          ))}
      </div>
      <dl className='grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8'>
        {metrics.map(([label, value]) => (
          <div
            key={label}
            className='bg-muted/20 min-w-0 rounded-md border p-3'
          >
            <dt className='text-muted-foreground text-xs break-words'>
              {label}
            </dt>
            <dd className='mt-1 font-semibold tabular-nums'>{value}</dd>
          </div>
        ))}
      </dl>
      <Accordion>
        <AccordionItem value='evidence'>
          <AccordionTrigger>{t('View risk evidence')}</AccordionTrigger>
          <AccordionContent>
            <div className='min-w-0 space-y-5 pt-2'>
              <StaticDataTable
                columns={[
                  {
                    id: 'dimension',
                    header: t('Dimension'),
                    cell: (item: RiskDimension) => labels[item.key],
                  },
                  {
                    id: 'value',
                    header: t('Observed'),
                    cell: (item: RiskDimension) => item.value,
                  },
                  {
                    id: 'threshold',
                    header: t('Trigger threshold'),
                    cell: (item: RiskDimension) => `≥ ${item.threshold}`,
                  },
                  {
                    id: 'points',
                    header: t('Points'),
                    cell: (item: RiskDimension) => `+${item.points}`,
                  },
                ]}
                data={user.dimensions}
                getRowKey={(item) => item.key}
              />
              <div className='grid min-w-0 gap-5 lg:grid-cols-2'>
                <section className='min-w-0 space-y-2'>
                  <h3 className='font-medium'>
                    {t('API source IPs')} ({user.ip_count}) · {t('Top 20')}
                  </h3>
                  <ul className='space-y-2'>
                    {user.request_ips.map((ip) => (
                      <IPEvidence
                        key={ip.ip || ip.masked_ip}
                        ip={ip.ip}
                        maskedIP={ip.masked_ip}
                      >
                        {t('{{requests}} requests · {{users}} accounts', {
                          requests: ip.requests,
                          users: ip.users,
                        })}
                      </IPEvidence>
                    ))}
                  </ul>
                  {!user.request_ips.length ? (
                    <p className='text-muted-foreground'>
                      {t('No recorded API IPs')}
                    </p>
                  ) : null}
                </section>
                <section className='min-w-0 space-y-2'>
                  <h3 className='font-medium'>
                    {t('Shared API IPs')} ({user.shared_ip_count}) ·{' '}
                    {t('Top 20')}
                  </h3>
                  <ul className='space-y-2'>
                    {user.shared_ips.map((ip) => (
                      <IPEvidence
                        key={ip.ip || ip.masked_ip}
                        ip={ip.ip}
                        maskedIP={ip.masked_ip}
                      >
                        {t('{{requests}} requests · {{users}} accounts', {
                          requests: ip.requests,
                          users: ip.users,
                        })}
                      </IPEvidence>
                    ))}
                  </ul>
                  {!user.shared_ips.length ? (
                    <p className='text-muted-foreground'>
                      {t('No shared API IPs')}
                    </p>
                  ) : null}
                </section>
                <section className='min-w-0 space-y-2'>
                  <h3 className='font-medium'>
                    {t('Related creation IPs')} ({user.related_ips.length})
                  </h3>
                  <ul className='space-y-2'>
                    {user.related_ips.map((ip) => (
                      <IPEvidence
                        key={ip.ip || ip.masked_ip}
                        ip={ip.ip}
                        maskedIP={ip.masked_ip}
                      >
                        {t(
                          '{{users}} users · {{userKeys}} keys for this user · {{totalKeys}} keys total',
                          {
                            users: ip.distinct_user_count,
                            userKeys: ip.user_token_count,
                            totalKeys: ip.total_token_count,
                          }
                        )}
                      </IPEvidence>
                    ))}
                  </ul>
                  {user.token_count > 0 ? (
                    <div className='space-y-1 text-xs'>
                      <h4>{t('Creation time range')}</h4>
                      <div className='flex flex-wrap gap-2'>
                        <TimestampCell
                          timestamp={user.first_created_at}
                          format='absolute'
                          justNowLabel={t('Just now')}
                        />
                        <span>→</span>
                        <TimestampCell
                          timestamp={user.last_created_at}
                          format='absolute'
                          justNowLabel={t('Just now')}
                        />
                      </div>
                    </div>
                  ) : null}
                  {!user.related_ips.length ? (
                    <p className='text-muted-foreground'>
                      {t('No shared creation IPs')}
                    </p>
                  ) : null}
                </section>
                <section className='min-w-0 space-y-2'>
                  <h3 className='font-medium'>
                    {t('STUN IPs')} · {t('Top 20')}
                  </h3>
                  <p className='text-muted-foreground text-xs'>
                    {t(
                      'Browser-reported, unverified. Only shared full addresses affect the score; IPv6 carries more weight.'
                    )}
                  </p>
                  <p className='text-muted-foreground text-xs'>
                    {t('Shared creation and STUN addresses are counted once.')}
                  </p>
                  <ul className='space-y-2'>
                    {(user.stun_ips ?? []).map((ip) => (
                      <IPEvidence
                        key={ip.ip || ip.masked_ip}
                        ip={ip.ip}
                        maskedIP={ip.masked_ip}
                      >
                        {ip.family === 'ipv6' ? 'IPv6' : 'IPv4'} ·{' '}
                        {t(
                          '{{users}} users · {{userKeys}} keys for this user · {{totalKeys}} keys total',
                          {
                            users: ip.distinct_user_count,
                            userKeys: ip.user_token_count,
                            totalKeys: ip.total_token_count,
                          }
                        )}
                        <span className='flex flex-wrap gap-2'>
                          <TimestampCell
                            timestamp={ip.first_created_at}
                            format='absolute'
                            justNowLabel={t('Just now')}
                          />
                          <span>→</span>
                          <TimestampCell
                            timestamp={ip.last_created_at}
                            format='absolute'
                            justNowLabel={t('Just now')}
                          />
                        </span>
                      </IPEvidence>
                    ))}
                  </ul>
                  {!user.stun_ips?.length ? (
                    <p className='text-muted-foreground'>
                      {t('No recorded STUN IPs')}
                    </p>
                  ) : null}
                </section>
                <section className='min-w-0 space-y-2'>
                  <h3 className='font-medium'>
                    {t('API keys used')} ({user.request_token_count}) ·{' '}
                    {t('Top 20')}
                  </h3>
                  <ul className='space-y-1 break-words'>
                    {user.request_tokens.map((token) => (
                      <li key={token.id}>
                        #{token.id} {token.name} ·{' '}
                        {t('{{count}} recorded requests', {
                          count: token.requests,
                        })}
                      </li>
                    ))}
                  </ul>
                  {!user.request_tokens.length ? (
                    <p className='text-muted-foreground'>
                      {t('No recorded API keys')}
                    </p>
                  ) : null}
                  <h3 className='pt-2 font-medium'>
                    {t('API activity time range')}
                  </h3>
                  {user.request_count > 0 ? (
                    <div className='flex flex-wrap gap-2 text-xs'>
                      <TimestampCell
                        timestamp={user.first_request_at}
                        format='absolute'
                        justNowLabel={t('Just now')}
                      />
                      <span>→</span>
                      <TimestampCell
                        timestamp={user.last_request_at}
                        format='absolute'
                        justNowLabel={t('Just now')}
                      />
                    </div>
                  ) : (
                    <p className='text-muted-foreground'>
                      {t('No recorded requests')}
                    </p>
                  )}
                  {user.token_count > 0 ? (
                    <p>
                      {t('Keys created on shared IPs: {{count}}', {
                        count: user.token_count,
                      })}
                    </p>
                  ) : null}
                </section>
              </div>
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Network lookup sends the selected IP to ipwho.is and caches results for 24 hours. Provider information does not affect the score.'
                )}
              </p>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </article>
  )
}
