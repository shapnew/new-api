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
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import { familyColor } from '../lib/family-color'
import type { ReceiptLine } from '../lib/receipt'

interface ReceiptLinesProps {
  lines: ReceiptLine[]
  others: { models: number; count: number; quota: number } | null
  pending: number
}

const PRINT_EASE = [0.22, 1, 0.36, 1] as const

/** Itemised receipt lines that "print" in as they appear. */
export function ReceiptLines(props: ReceiptLinesProps) {
  const { t, i18n } = useTranslation()
  const reduced = useReducedMotion()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const money = (quota: number) =>
    formatQuotaWithCurrency(quota, {
      digitsLarge: 2,
      digitsSmall: 4,
      abbreviate: false,
      locale,
    })

  return (
    <ul className='mt-5 font-mono text-[13.5px]'>
      <AnimatePresence initial={false}>
        {props.lines.map((line) => (
          <motion.li
            key={line.model}
            layout='position'
            initial={
              reduced ? false : { opacity: 0, clipPath: 'inset(0 0 100% 0)' }
            }
            animate={{ opacity: 1, clipPath: 'inset(0 0 0% 0)' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: PRINT_EASE }}
            className='relative flex items-baseline py-[7px]'
          >
            <span
              className='relative mr-2 size-1.5 shrink-0 -translate-y-0.5 rounded-full'
              style={{ background: familyColor(line.model) }}
              aria-hidden='true'
            />
            <span className='text-foreground relative truncate'>
              {line.model}
            </span>
            <span className='text-muted-foreground relative ml-3 shrink-0'>
              ×{formatNumber(line.count, locale)}
            </span>
            <span className='fox-leader relative' aria-hidden='true' />
            <span className='text-foreground relative shrink-0 tabular-nums'>
              {money(line.quota)}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
      {props.others && (
        <li className='text-muted-foreground flex items-baseline py-[7px]'>
          <span className='mr-2 size-1.5 shrink-0 -translate-y-0.5 rounded-full bg-[var(--fox-l-other)]' />
          <span className='truncate'>
            {t('{{count}} more models', { count: props.others.models })}
          </span>
          <span className='ml-3 shrink-0'>
            ×{formatNumber(props.others.count, locale)}
          </span>
          <span className='fox-leader' aria-hidden='true' />
          <span className='shrink-0 tabular-nums'>
            {money(props.others.quota)}
          </span>
        </li>
      )}
      {props.pending > 0 && (
        <li className='text-muted-foreground flex items-baseline py-[7px]'>
          <span className='fox-live-dot bg-fox-olive mr-2 size-1.5 shrink-0 -translate-y-0.5 rounded-full' />
          <span className='truncate'>
            {t('Latest calls, still being tallied')}
          </span>
          <span className='fox-leader' aria-hidden='true' />
          <span className='shrink-0 tabular-nums'>{money(props.pending)}</span>
        </li>
      )}
    </ul>
  )
}
