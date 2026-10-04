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
import { ExternalLink, Loader2, Sparkles, Train } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export interface SakuraTicketCardProps {
  redemptionCode: string
  onRedemptionCodeChange: (code: string) => void
  onRedeem: () => void
  redeeming: boolean
  topupLink?: string
  className?: string
}

/**
 * Vintage tram / train passenger ticket (時間切符) for redeeming codes in Sakura theme.
 * Features perforated edges, punched notches, train identification, and a vermilion station stamp.
 */
export function SakuraTicketCard(props: SakuraTicketCardProps) {
  const { t } = useTranslation()

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border-2 border-dashed border-pink-300/60 bg-gradient-to-br from-amber-50/70 via-rose-50/40 to-pink-50/60 p-4 shadow-sm transition-all dark:border-pink-400/30 dark:from-[#1f1527]/90 dark:via-[#191122]/90 dark:to-[#251830]/90 sm:p-6',
        props.className
      )}
    >
      {/* Ticket punched notches on the sides */}
      <div
        className='absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full border-r-2 border-dashed border-pink-300/60 bg-card dark:border-pink-400/30'
        aria-hidden='true'
      />
      <div
        className='absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full border-l-2 border-dashed border-pink-300/60 bg-card dark:border-pink-400/30'
        aria-hidden='true'
      />

      {/* Retro Ticket Inner Frame */}
      <div className='relative rounded-lg border border-pink-200/60 bg-white/50 p-4 backdrop-blur-xs dark:border-pink-400/15 dark:bg-black/20 sm:p-5'>
        {/* Header: Train Number, Route & Station Stamp */}
        <div className='flex flex-wrap items-start justify-between gap-4 border-b border-dashed border-pink-200/80 pb-4 dark:border-pink-400/20'>
          <div className='space-y-1'>
            <div className='flex items-center gap-2'>
              <span className='inline-flex items-center gap-1.5 rounded-sm bg-pink-100/90 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-pink-900 uppercase dark:bg-pink-950/60 dark:text-pink-200'>
                <Train className='size-3 text-pink-700 dark:text-pink-300' />
                No. 0326 · {t('Time Tram Special Express')}
              </span>
              <span className='font-serif text-[11px] text-muted-foreground'>
                {t('This World ➔ Terminal of Time')}
              </span>
            </div>
            <h3 className='font-serif text-base font-semibold tracking-wide text-foreground sm:text-lg'>
              {t('Time Ticket to the Terminal of Time')}
            </h3>
          </div>

          {/* Authentic Japanese Station Ink Stamp (朱肉印章) */}
          <div
            className='flex size-18 shrink-0 rotate-[-10deg] flex-col items-center justify-center rounded-full border-2 border-double border-rose-600/85 p-1 text-center select-none dark:border-rose-400/85 sm:size-20'
            aria-hidden='true'
          >
            <span className='font-serif text-[9px] font-bold tracking-widest text-rose-600 dark:text-rose-400'>
              刻の終着駅
            </span>
            <div className='my-0.5 w-full border-t border-rose-600/60 dark:border-rose-400/60' />
            <span className='font-serif text-[10px] font-extrabold tracking-wider text-rose-600 dark:text-rose-400'>
              {t('Boarding Memorial')}
            </span>
            <span className='font-mono text-[8px] text-rose-600/80 dark:text-rose-400/80'>
              03.26 · {t('Ticket Stamp')}
            </span>
          </div>
        </div>

        {/* Middle: Code Input and Check-in Boarding Button */}
        <div className='mt-4 space-y-3'>
          <Label
            htmlFor='sakura-redemption-code'
            className='text-xs font-medium tracking-wider text-muted-foreground uppercase'
          >
            {t('Enter time ticket redemption code')}
          </Label>
          <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]'>
            <Input
              id='sakura-redemption-code'
              value={props.redemptionCode}
              onChange={(e) => props.onRedemptionCodeChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !props.redeeming && props.redemptionCode.trim()) {
                  props.onRedeem()
                }
              }}
              placeholder={t('Enter time ticket redemption code')}
              className='h-10 min-w-0 border-pink-200/70 bg-background/80 font-mono tracking-wider focus-visible:ring-pink-400 dark:border-pink-400/30'
            />
            <Button
              onClick={props.onRedeem}
              disabled={props.redeeming || !props.redemptionCode.trim()}
              className='h-10 px-5 font-serif font-semibold tracking-wider text-white shadow-xs transition-transform active:scale-95'
            >
              {props.redeeming ? (
                <>
                  <Loader2 className='mr-2 size-4 animate-spin' />
                  {t('Checking Ticket...')}
                </>
              ) : (
                <>
                  <Sparkles className='mr-1.5 size-4 text-pink-200' />
                  {t('Punch Ticket & Board')}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Footer: Monologue & external link */}
        <div className='mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-pink-200/70 pt-3 text-xs text-muted-foreground dark:border-pink-400/20'>
          <p className='font-serif text-[11px] text-muted-foreground/90 italic'>
            {t(
              'Board with this ticket; may magic and happiness accompany your journey.'
            )}
          </p>
          {props.topupLink && (
            <a
              href={props.topupLink}
              target='_blank'
              rel='noopener noreferrer'
              className='inline-flex items-center gap-1 font-serif text-[11px] text-primary underline-offset-4 hover:underline'
            >
              {t('Get time ticket here')}
              <ExternalLink className='size-3' />
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
