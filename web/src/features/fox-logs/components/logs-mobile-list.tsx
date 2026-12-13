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
import type { Table } from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useUsageLogsContext } from '@/features/usage-logs/components/usage-logs-provider'
import { LOG_TYPE_ENUM } from '@/features/usage-logs/constants'
import type { UsageLog } from '@/features/usage-logs/data/schema'
import {
  parseLogOther,
  renderAuditContent,
  renderLogContent,
} from '@/features/usage-logs/lib/format'
import { isDisplayableLogType } from '@/features/usage-logs/lib/utils'
import dayjs from '@/lib/dayjs'
import { formatLogQuota, formatUseTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import { HIDDEN_VALUE, isUnchargedError } from '../lib/log-facts'
import { LogModelName, LogTypePill } from './log-cells'

interface FoxLogsMobileListProps<TData> {
  table: Table<TData>
  isLoading: boolean
  isAdmin: boolean
  emptyTitle: string
  emptyDescription: string
  onOpen: (log: UsageLog) => void
}

function LogsMobileSkeleton() {
  const { t } = useTranslation()
  return (
    <div
      role='status'
      aria-label={t('Loading')}
      aria-busy='true'
      className='bg-card divide-border/70 divide-y overflow-hidden rounded-xl border'
    >
      {[1, 2, 3, 4].map((item) => (
        <div key={item} className='space-y-2 px-4 py-3'>
          <div className='flex items-center justify-between gap-3'>
            <Skeleton className='h-4 w-40 rounded' />
            <Skeleton className='h-4 w-14 rounded' />
          </div>
          <Skeleton className='h-3.5 w-56 rounded' />
        </div>
      ))}
    </div>
  )
}

function costText(log: UsageLog, visible: boolean, notCharged: string) {
  if (!isDisplayableLogType(log.type)) return ''
  if (isUnchargedError(log)) return notCharged
  return visible ? formatLogQuota(log.quota) : HIDDEN_VALUE
}

/** One tappable line per call; the receipt drawer holds the details. */
function LogMobileRow(props: {
  log: UsageLog
  isAdmin: boolean
  onOpen: (log: UsageLog) => void
}) {
  const { t } = useTranslation()
  const { sensitiveVisible } = useUsageLogsContext()
  const log = props.log
  const failed = log.type === LOG_TYPE_ENUM.ERROR
  const time = dayjs.unix(log.created_at)
  const clock = time.isSame(dayjs(), 'day')
    ? time.format('HH:mm:ss')
    : time.format('MM-DD HH:mm')
  const showModel = isDisplayableLogType(log.type) && !!log.model_name
  const showTokens =
    log.type === LOG_TYPE_ENUM.CONSUME &&
    (log.prompt_tokens > 0 || log.completion_tokens > 0)
  const mask = (value: string) => (sensitiveVisible ? value : HIDDEN_VALUE)
  const cost = costText(log, sensitiveVisible, t('Not charged'))
  const other = showModel ? null : parseLogOther(log.other)
  const localizedContent =
    renderAuditContent(other, t) ?? renderLogContent(other, t) ?? log.content

  return (
    <Button
      type='button'
      variant='ghost'
      onClick={() => props.onOpen(log)}
      aria-label={`${t('Log Details')} ${clock}`}
      className={cn(
        'h-auto w-full flex-col items-stretch gap-1 rounded-none px-4 py-3 text-left font-normal whitespace-normal',
        failed &&
          'bg-destructive/[0.04] shadow-[inset_3px_0_0_var(--destructive)]'
      )}
    >
      <span className='flex min-w-0 items-center justify-between gap-3'>
        <span className='min-w-0 flex-1 text-[13px]'>
          {showModel ? (
            <LogModelName log={log} />
          ) : (
            <span className='text-foreground line-clamp-2'>
              {localizedContent || t('Log Details')}
            </span>
          )}
        </span>
        {cost && (
          <span
            className={cn(
              'shrink-0 font-mono text-[13px] tabular-nums',
              isUnchargedError(log)
                ? 'text-muted-foreground'
                : 'text-foreground'
            )}
          >
            {cost}
          </span>
        )}
      </span>
      <span className='text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]'>
        {log.type !== LOG_TYPE_ENUM.CONSUME && <LogTypePill type={log.type} />}
        <span className='font-mono tabular-nums'>{clock}</span>
        {props.isAdmin && log.username && <span>· {mask(log.username)}</span>}
        {log.token_name && isDisplayableLogType(log.type) && (
          <span className='max-w-[10rem] truncate'>
            · {mask(log.token_name)}
          </span>
        )}
        {showTokens && (
          <span className='tabular-nums'>
            · {log.prompt_tokens.toLocaleString()}/
            {log.completion_tokens.toLocaleString()}
          </span>
        )}
        {showTokens && log.use_time > 0 && (
          <span className='tabular-nums'>· {formatUseTime(log.use_time)}</span>
        )}
      </span>
      {failed && log.content && (
        <span className='text-destructive line-clamp-2 text-[12.5px] [overflow-wrap:anywhere]'>
          {log.content}
        </span>
      )}
    </Button>
  )
}

/** Phone layout of the call logs, following the approved design. */
export function FoxLogsMobileList<TData>(props: FoxLogsMobileListProps<TData>) {
  if (props.isLoading) return <LogsMobileSkeleton />
  const rows = props.table.getRowModel().rows
  if (rows.length === 0) {
    return (
      <EmptyState
        bordered
        className='bg-card min-h-[220px] rounded-xl'
        title={props.emptyTitle}
        description={props.emptyDescription}
      />
    )
  }
  return (
    // Bottom margin keeps the last row clear of the floating support button.
    <div className='bg-card divide-border/70 mb-16 min-w-0 divide-y overflow-hidden rounded-xl border'>
      {rows.map((row) => (
        <LogMobileRow
          key={row.id}
          log={row.original as UsageLog}
          isAdmin={props.isAdmin}
          onOpen={props.onOpen}
        />
      ))}
    </div>
  )
}
