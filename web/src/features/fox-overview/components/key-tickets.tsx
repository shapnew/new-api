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
import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Copy, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Stamp, type StampTone } from '@/components/fox/stamp'
import { Button } from '@/components/ui/button'
import { updateApiKeyStatus } from '@/features/keys/api'
import {
  API_KEY_STATUS,
  API_KEY_STATUSES,
  ERROR_MESSAGES,
  SUCCESS_MESSAGES,
} from '@/features/keys/constants'
import type { ApiKey } from '@/features/keys/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { handleServerError } from '@/lib/handle-server-error'

import { useCopyWithKey } from '../hooks/use-copy-key'
import { maskKey } from '../lib/snippets'

interface KeyTicketsProps {
  keys: ApiKey[]
  siteName: string
  onCreateKey: () => void
}

const STAMP_TONE: Record<number, StampTone> = {
  [API_KEY_STATUS.ENABLED]: 'olive',
  [API_KEY_STATUS.DISABLED]: 'gray',
  [API_KEY_STATUS.EXPIRED]: 'kraft',
  [API_KEY_STATUS.EXHAUSTED]: 'danger',
}

function KeyTicket(props: { apiKey: ApiKey; siteName: string }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const { copy, pendingId } = useCopyWithKey()
  const [toggling, setToggling] = useState(false)
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const key = props.apiKey
  const status =
    API_KEY_STATUSES[key.status] ?? API_KEY_STATUSES[API_KEY_STATUS.DISABLED]
  const money = (quota: number) =>
    formatQuotaWithCurrency(quota, {
      digitsLarge: 2,
      digitsSmall: 4,
      abbreviate: false,
      locale,
    })
  const expires =
    key.expired_time === -1
      ? t('Never expires')
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
          new Date(key.expired_time * 1000)
        )
  const canToggle =
    key.status === API_KEY_STATUS.ENABLED ||
    key.status === API_KEY_STATUS.DISABLED

  // Same request and messages as the API keys page — no new rules here.
  const toggleStatus = async () => {
    const enabling = key.status !== API_KEY_STATUS.ENABLED
    setToggling(true)
    try {
      const result = await updateApiKeyStatus(
        key.id,
        enabling ? API_KEY_STATUS.ENABLED : API_KEY_STATUS.DISABLED
      )
      if (result.success) {
        toast.success(
          t(
            enabling
              ? SUCCESS_MESSAGES.API_KEY_ENABLED
              : SUCCESS_MESSAGES.API_KEY_DISABLED
          )
        )
        await queryClient.invalidateQueries({
          queryKey: ['fox-overview', 'keys'],
        })
      } else {
        handleServerError(result, t(ERROR_MESSAGES.STATUS_UPDATE_FAILED))
      }
    } catch (error) {
      handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
    } finally {
      setToggling(false)
    }
  }

  return (
    <div className='fox-drop-paper'>
      <div className='fox-ticket-notch bg-card relative rounded-2xl px-6 py-5'>
        <div className='min-w-0 pr-16'>
          <p className='text-foreground truncate text-[1.05rem] font-semibold'>
            {key.name}
          </p>
          <div className='mt-1 flex items-center gap-1'>
            <span className='text-muted-foreground truncate font-mono text-[13px]'>
              {maskKey(`sk-${key.key}`)}
            </span>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              className='size-7'
              disabled={pendingId === key.id}
              aria-label={t('Copy key')}
              onClick={() => {
                void copy(key.id, (fullKey) => fullKey)
              }}
            >
              <Copy />
            </Button>
          </div>
        </div>
        <p className='text-muted-foreground mt-3 text-[12.5px]'>
          {key.unlimited_quota
            ? t('Used {{used}} · no limit', { used: money(key.used_quota) })
            : t('Used {{used}} · {{remain}} left', {
                used: money(key.used_quota),
                remain: money(key.remain_quota),
              })}
          <br />
          {expires}
        </p>
        <div className='absolute top-3 right-4'>
          <Stamp
            text={t(status.label)}
            caption={props.siteName}
            tone={STAMP_TONE[key.status] ?? 'gray'}
            size={58}
          />
        </div>
        {canToggle && (
          <Button
            type='button'
            variant='link'
            size='sm'
            disabled={toggling}
            onClick={() => {
              void toggleStatus()
            }}
            className='text-fox-clay-ink mt-3 h-auto px-0 text-[13px] font-normal'
          >
            {key.status === API_KEY_STATUS.ENABLED ? t('Disable') : t('Enable')}
          </Button>
        )}
      </div>
    </div>
  )
}

/** The three most relevant keys, as stamped tickets. */
export function KeyTickets(props: KeyTicketsProps) {
  const { t } = useTranslation()
  return (
    <section aria-label={t('My keys')}>
      <div className='flex flex-wrap items-baseline justify-between gap-2'>
        <h2 className='font-fox-serif text-foreground text-[1.35rem] font-semibold'>
          {t('My keys')}
        </h2>
        <div className='flex items-center gap-3'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={props.onCreateKey}
          >
            <Plus data-icon='inline-start' />
            {t('New key')}
          </Button>
          <Link
            to='/keys'
            className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[13px]'
          >
            {t('Manage all')}
            <ArrowRight className='size-3.5' aria-hidden='true' />
          </Link>
        </div>
      </div>
      {props.keys.length === 0 ? (
        <p className='text-muted-foreground mt-4 text-[14px]'>
          {t('No keys yet.')}
        </p>
      ) : (
        <div className='mt-4 grid grid-cols-1 gap-5 md:grid-cols-3'>
          {props.keys.slice(0, 3).map((key) => (
            <KeyTicket key={key.id} apiKey={key} siteName={props.siteName} />
          ))}
        </div>
      )}
    </section>
  )
}
