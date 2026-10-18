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
import type { Row } from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'

import { Stamp, type StampTone } from '@/components/fox/stamp'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { ApiKeyCell } from '@/features/keys/components/api-keys-cells'
import { API_KEY_STATUS, API_KEY_STATUSES } from '@/features/keys/constants'
import type { ApiKey } from '@/features/keys/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatTimestampRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

import { ratioText } from '../hooks/use-group-ratios'
import { isStaleKey, keyExpiry, keyQuota } from '../lib/key-ticket'
import { KeyActions } from './key-actions'
import { KeyRestrictions } from './key-restrictions'

const STAMP_TONE: Record<number, StampTone> = {
  [API_KEY_STATUS.ENABLED]: 'olive',
  [API_KEY_STATUS.DISABLED]: 'gray',
  [API_KEY_STATUS.EXPIRED]: 'kraft',
  [API_KEY_STATUS.EXHAUSTED]: 'danger',
}

type KeyTicketProps = {
  row: Row<ApiKey>
  now: number
  siteName: string
  userGroup: string
  ratios: Record<string, number | string>
  selecting: boolean
}

/** Bar colour (via currentColor), the keys table's thresholds in warm tones. */
function progressTone(percent: number, inactive: boolean) {
  if (inactive) return 'text-muted-foreground/40'
  if (percent <= 10) return 'text-destructive'
  if (percent <= 30) return 'text-fox-kraft'
  return 'text-fox-olive'
}

/**
 * One API key as a ticket: name and key, quota with a bar, group and
 * limits, usage and expiry, then actions and the status stamp. Every value
 * is the key's real field; nothing is derived beyond the table's own math.
 */
export function KeyTicket(props: KeyTicketProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const apiKey = props.row.original
  const status =
    API_KEY_STATUSES[apiKey.status] ?? API_KEY_STATUSES[API_KEY_STATUS.DISABLED]
  const quota = keyQuota(apiKey)
  const expiry = keyExpiry(apiKey.expired_time, props.now)
  const money = (value: number) =>
    formatQuotaWithCurrency(value, {
      digitsLarge: 2,
      digitsSmall: 4,
      abbreviate: false,
      locale,
    })
  const date = (seconds: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
      new Date(seconds * 1000)
    )
  const inactive =
    apiKey.status !== API_KEY_STATUS.ENABLED ||
    quota.remaining <= 0 ||
    expiry === 'expired'

  const group = (apiKey.group ?? '').trim()
  let groupLabel = group
  let groupNote = ratioText(props.ratios[group])
  if (!group) {
    groupLabel = t('Follow your account group')
    groupNote = [props.userGroup, ratioText(props.ratios[props.userGroup])]
      .filter(Boolean)
      .join(' ')
  } else if (group === 'auto') {
    groupLabel = `${t('Cross-group')} · ${t('Auto')}`
    groupNote = apiKey.cross_group_retry
      ? t('Retry in the next group on failure')
      : ''
  }

  let expiryText = t('Never expires')
  if (expiry === 'active') {
    expiryText = t('Expires {{date}}', { date: date(apiKey.expired_time) })
  } else if (expiry === 'expired') {
    expiryText = t('Expired on {{date}}', { date: date(apiKey.expired_time) })
  }

  return (
    <div className='fox-drop-paper'>
      <article
        aria-label={apiKey.name}
        className={cn(
          'fox-ticket-notch bg-card relative rounded-2xl px-5 py-4 transition-colors sm:px-6 sm:py-5',
          props.row.getIsSelected() && 'bg-fox-clay-soft/60'
        )}
      >
        <div className='grid gap-x-6 gap-y-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,0.95fr)_minmax(0,1.15fr)_minmax(0,1fr)_13.5rem] md:items-center'>
          <div className='flex min-w-0 items-start gap-3 max-md:pr-16'>
            {props.selecting && (
              <Checkbox
                checked={props.row.getIsSelected()}
                onCheckedChange={(value) => props.row.toggleSelected(!!value)}
                aria-label={t('Select {{name}}', { name: apiKey.name })}
                className='mt-1.5'
              />
            )}
            <div className='min-w-0'>
              <h3 className='font-fox-name text-foreground truncate text-[1.1rem] leading-snug font-semibold'>
                {apiKey.name}
              </h3>
              <div className='mt-1 text-[13px] [&_[data-slot=masked-value-trigger]]:font-mono'>
                <ApiKeyCell apiKey={apiKey} />
              </div>
            </div>
          </div>

          <div className='grid grid-cols-2 gap-4 md:contents'>
            <div className='min-w-0'>
              <p className='text-muted-foreground text-[12px]'>
                {quota.limited ? t('Remaining quota') : t('Quota')}
              </p>
              <p className='font-fox-serif text-foreground mt-0.5 truncate text-[1.15rem] font-semibold tabular-nums'>
                {quota.limited ? money(quota.remaining) : t('Unlimited')}
              </p>
              {quota.limited && (
                <Progress
                  value={quota.percent}
                  aria-label={t('Remaining percentage')}
                  className={cn(
                    'mt-1.5 w-full max-w-40 [&_[data-slot=progress-indicator]]:bg-current [&_[data-slot=progress-track]]:bg-fox-paper [&_[data-slot=progress-track]]:h-1.5',
                    progressTone(quota.percent, inactive)
                  )}
                />
              )}
              <p className='text-muted-foreground mt-1 text-[12px] tabular-nums'>
                {quota.limited
                  ? t('Used {{used}} / {{total}}', {
                      used: money(quota.used),
                      total: money(quota.total),
                    })
                  : t('Used {{used}}', { used: money(quota.used) })}
              </p>
            </div>

            <div className='min-w-0 space-y-1 text-[13px] leading-5'>
              <p className='flex min-w-0 items-baseline gap-1.5'>
                <span className='text-muted-foreground shrink-0'>
                  {t('Group')}
                </span>
                <span className='text-foreground min-w-0'>
                  {groupLabel}
                  {groupNote && (
                    <span className='text-muted-foreground ml-1.5 text-[12px]'>
                      {groupNote}
                    </span>
                  )}
                </span>
              </p>
              <KeyRestrictions apiKey={apiKey} />
            </div>
          </div>

          <div className='text-muted-foreground min-w-0 space-y-1 text-[13px] leading-5'>
            <p
              className={cn(
                isStaleKey(apiKey.accessed_time, props.now) && 'text-fox-kraft'
              )}
            >
              {apiKey.accessed_time > 0
                ? t('Last used {{time}}', {
                    time: formatTimestampRelative(
                      apiKey.accessed_time,
                      'seconds',
                      locale
                    ),
                  })
                : t('Never used')}
            </p>
            <p>{t('Created {{date}}', { date: date(apiKey.created_time) })}</p>
            <p className={cn(expiry === 'expired' && 'text-destructive')}>
              {expiryText}
            </p>
          </div>

          <div className='flex items-center justify-end gap-2 max-md:border-t max-md:pt-3'>
            <KeyActions apiKey={apiKey} now={props.now} />
            <div className='shrink-0 max-md:absolute max-md:top-3 max-md:right-4'>
              <Stamp
                text={t(status.label)}
                caption={props.siteName}
                tone={STAMP_TONE[apiKey.status] ?? 'gray'}
                size={58}
              />
            </div>
          </div>
        </div>
      </article>
    </div>
  )
}
