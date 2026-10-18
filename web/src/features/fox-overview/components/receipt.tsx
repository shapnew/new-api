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

import { Stamp } from '@/components/fox/stamp'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { cn } from '@/lib/utils'

import {
  rangeDateLabel,
  type BillRange,
  type ReceiptLine,
} from '../lib/receipt'
import { ReceiptLines } from './receipt-lines'
import { SlotNumber } from './slot-number'

interface ReceiptProps {
  range: BillRange
  onRangeChange: (range: BillRange) => void
  lines: ReceiptLine[]
  others: { models: number; count: number; quota: number } | null
  pending: number
  /** Total to print; prefers the real-time log total. */
  grandTotal: number
  loading: boolean
  available: boolean
  siteName: string
  className?: string
}

const RANGE_TITLE: Record<BillRange, string> = {
  today: "Today's bill",
  week: 'Last 7 days',
  month: 'Last 30 days',
}

function isBillRange(value: unknown): value is BillRange {
  return value === 'today' || value === 'week' || value === 'month'
}

function ReceiptBody(props: ReceiptProps) {
  const { t } = useTranslation()
  if (props.loading) {
    return (
      <div className='mt-6 flex flex-col gap-3'>
        <Skeleton className='h-4 w-11/12' />
        <Skeleton className='h-4 w-9/12' />
        <Skeleton className='h-4 w-10/12' />
      </div>
    )
  }
  if (!props.available) {
    return (
      <p className='border-fox-line-strong text-muted-foreground mt-8 rounded-xl border border-dashed px-4 py-8 text-center text-[14px]'>
        {t('The bill could not be loaded right now. Try again in a moment.')}
      </p>
    )
  }
  if (props.lines.length === 0 && props.pending <= 0) {
    return (
      <div className='border-fox-line-strong text-muted-foreground mt-8 rounded-xl border border-dashed px-4 py-8 text-center text-[14px]'>
        <p>
          {t('No calls in this period yet. Your first one will print here.')}
        </p>
        <Link
          to='/playground'
          className='text-fox-clay-ink mt-2 inline-block hover:underline'
        >
          {t('Try one in the playground')}
        </Link>
      </div>
    )
  }
  return (
    <ReceiptLines
      lines={props.lines}
      others={props.others}
      pending={props.pending}
    />
  )
}

/**
 * The bill (console scheme B): per-model spend printed like a paper
 * receipt with its total, for today, the last 7 or the last 30 days.
 */
export function Receipt(props: ReceiptProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const title = t(RANGE_TITLE[props.range])
  const total = formatQuotaWithCurrency(props.grandTotal, {
    digitsLarge: 2,
    digitsSmall: 4,
    abbreviate: false,
    locale,
  })

  return (
    <section
      aria-label={title}
      className={cn('fox-drop-paper', props.className)}
    >
      <div className='fox-receipt-edge bg-fox-receipt relative rounded-t-[20px] px-7 pt-7 pb-12'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <h2 className='font-fox-serif text-foreground min-w-0 text-[clamp(1.5rem,2.4vw,2.05rem)] leading-tight font-semibold'>
            {title}
            <span className='text-muted-foreground/80 mx-2' aria-hidden='true'>
              ·
            </span>
            <span className='whitespace-nowrap'>
              {rangeDateLabel(props.range, locale)}
            </span>
          </h2>
          <ToggleGroup
            value={[props.range]}
            onValueChange={(values) => {
              if (isBillRange(values[0])) props.onRangeChange(values[0])
            }}
            variant='outline'
            size='sm'
            aria-label={t('Bill period')}
          >
            <ToggleGroupItem value='today'>{t('Today')}</ToggleGroupItem>
            <ToggleGroupItem value='week'>{t('7 days')}</ToggleGroupItem>
            <ToggleGroupItem value='month'>{t('30 days')}</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <ReceiptBody {...props} />

        <div className='fox-perforation-h my-5 h-2' aria-hidden='true' />
        <div className='relative flex items-center justify-between'>
          <div className='pointer-events-none absolute top-1/2 left-[40%] -translate-y-1/2 opacity-75 max-sm:hidden'>
            <Stamp
              text={t('Settled live')}
              caption={props.siteName}
              tone='clay'
              size={84}
              rotate={-12}
            />
          </div>
          <span className='font-fox-serif text-foreground text-[22px] font-semibold'>
            {t('Bill total')}
          </span>
          <span className='font-fox-serif text-fox-clay-ink text-[clamp(2.2rem,3.6vw,2.9rem)] leading-none font-semibold'>
            <SlotNumber value={total} />
          </span>
        </div>
      </div>
    </section>
  )
}
