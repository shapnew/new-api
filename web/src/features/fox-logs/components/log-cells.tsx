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
import { ChevronRight, CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { FoxPill } from '@/components/fox/fox-pill'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { LogCostDisplay } from '@/features/usage-logs/components/log-cost-display'
import { useUsageLogsContext } from '@/features/usage-logs/components/usage-logs-provider'
import { LOG_TYPE_ENUM } from '@/features/usage-logs/constants'
import type { UsageLog } from '@/features/usage-logs/data/schema'
import {
  formatModelName,
  parseLogOther,
} from '@/features/usage-logs/lib/format'
import { isResponseModelMismatch } from '@/features/usage-logs/lib/response-model'
import {
  getLogTypeConfig,
  isDisplayableLogType,
  isTimingLogType,
} from '@/features/usage-logs/lib/utils'
import dayjs from '@/lib/dayjs'
import { formatUseTime } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'

import {
  HIDDEN_VALUE,
  LOG_TYPE_TONE,
  isUnchargedError,
  logCacheTokens,
  logGroupText,
  logTokensPerSecond,
} from '../lib/log-facts'

export function LogTypePill(props: { type: number }) {
  const { t } = useTranslation()
  return (
    <FoxPill tone={LOG_TYPE_TONE[props.type] ?? 'neutral'}>
      {t(getLogTypeConfig(props.type).label)}
    </FoxPill>
  )
}

/** Model icon and name; mapped and mismatched models get a quiet second line. */
export function LogModelName(props: { log: UsageLog; size?: 'sm' | 'md' }) {
  const { t } = useTranslation()
  const model = formatModelName(props.log)
  if (!model.name) return <span className='text-muted-foreground'>—</span>
  const provider = resolveModelProvider(model.name)
  const iconSize = props.size === 'md' ? 18 : 16
  const mismatch =
    isResponseModelMismatch(model.responseModel) && model.responseModel
  return (
    <span className='flex min-w-0 flex-col gap-0.5'>
      <span className='text-foreground inline-flex min-w-0 items-center gap-2 font-mono'>
        {provider?.icon && (
          <span
            className='flex shrink-0 items-center justify-center'
            aria-hidden='true'
          >
            {getLobeIcon(provider.icon, iconSize)}
          </span>
        )}
        <span className='truncate' title={model.name}>
          {model.name}
        </span>
      </span>
      {model.actualModel && (
        <span
          className='text-muted-foreground truncate text-[11.5px]'
          title={model.actualModel}
        >
          {t('Actual Model')}: {model.actualModel}
        </span>
      )}
      {mismatch && (
        <span className='text-fox-kraft truncate text-[11.5px]'>
          {t('Response model: {{model}}', {
            model: mismatch.returned_model,
          })}
        </span>
      )}
    </span>
  )
}

/** Time of day; the date when it is not today; the type unless it is a plain call. */
export function LogTimeCell(props: { log: UsageLog }) {
  const time = dayjs.unix(props.log.created_at)
  const today = time.isSame(dayjs(), 'day')
  const typed = props.log.type !== LOG_TYPE_ENUM.CONSUME
  return (
    <div className='flex min-w-0 flex-col items-start gap-1'>
      <span className='text-foreground font-mono text-[13px] tabular-nums'>
        {time.format('HH:mm:ss')}
      </span>
      {(typed || !today) && (
        <span className='text-muted-foreground flex items-center gap-1.5 text-[12px] tabular-nums'>
          {typed && <LogTypePill type={props.log.type} />}
          {!today && time.format('MM-DD')}
        </span>
      )}
    </div>
  )
}

export function LogModelCell(props: { log: UsageLog }) {
  if (!isDisplayableLogType(props.log.type)) return null
  return (
    <div className='max-w-[240px] min-w-0 text-[13px]'>
      <LogModelName log={props.log} />
    </div>
  )
}

/** Key name with its group and ratio underneath, in plain text. */
export function LogKeyCell(props: { log: UsageLog }) {
  const { sensitiveVisible } = useUsageLogsContext()
  const log = props.log
  if (!isDisplayableLogType(log.type) || !log.token_name) return null
  const group = logGroupText(log)
  return (
    <div className='flex max-w-[200px] min-w-0 flex-col gap-0.5'>
      <span
        className='text-foreground truncate text-[13px]'
        title={sensitiveVisible ? log.token_name : undefined}
      >
        {sensitiveVisible ? log.token_name : HIDDEN_VALUE}
      </span>
      {group && (
        <span className='text-muted-foreground truncate text-[12px] tabular-nums'>
          {sensitiveVisible ? group : HIDDEN_VALUE}
        </span>
      )}
    </div>
  )
}

/** "Streamed · 107 t/s" over "First token 1.3s · Total 3.7s". */
export function LogTimingCell(props: { log: UsageLog }) {
  const { t } = useTranslation()
  const log = props.log
  if (!isTimingLogType(log.type)) return null
  const other = parseLogOther(log.other)
  const tps = log.is_stream ? logTokensPerSecond(log) : null
  let mode = log.is_stream ? t('Streamed') : t('Not streamed')
  if (other?.is_task) mode = other.task_sync ? t('Sync') : t('Async')
  const streamStatus = other?.stream_status
  const streamBroken =
    log.is_stream && streamStatus?.status && streamStatus.status !== 'ok'
  const firstToken =
    log.is_stream && other?.frt != null && other.frt > 0
      ? formatUseTime(other.frt / 1000)
      : null
  return (
    <div className='text-muted-foreground flex min-w-0 flex-col gap-0.5 text-[12.5px] leading-5 tabular-nums'>
      <span className='text-foreground inline-flex items-center gap-1'>
        {mode}
        {tps != null && (
          <span className='text-muted-foreground'>· {tps} t/s</span>
        )}
        {streamBroken && (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  className='text-destructive inline-flex'
                  role='img'
                  aria-label={t('Stream Status')}
                />
              }
            >
              <CircleAlert className='size-3.5' aria-hidden='true' />
            </TooltipTrigger>
            <TooltipContent>
              {t('Stream Status')}:{' '}
              {streamStatus?.end_reason || streamStatus?.status}
            </TooltipContent>
          </Tooltip>
        )}
      </span>
      {(firstToken || log.use_time > 0) && (
        <span>
          {firstToken && (
            <>
              {t('First token')} {firstToken} ·{' '}
            </>
          )}
          {t('Total')} {formatUseTime(log.use_time)}
        </span>
      )}
    </div>
  )
}

/** Input / output tokens with cache counts; for errors, the reason instead. */
export function LogTokensCell(props: { log: UsageLog }) {
  const { t } = useTranslation()
  const log = props.log
  if (log.type === LOG_TYPE_ENUM.ERROR) {
    return (
      <p
        className='text-destructive line-clamp-2 max-w-[280px] text-[12.5px] leading-5 [overflow-wrap:anywhere] whitespace-normal'
        title={log.content}
      >
        {log.content || t('Error')}
      </p>
    )
  }
  if (!isDisplayableLogType(log.type)) return null
  const input = log.prompt_tokens || 0
  const output = log.completion_tokens || 0
  if (input === 0 && output === 0) {
    return <span className='text-muted-foreground text-xs'>—</span>
  }
  const cache = logCacheTokens(log)
  return (
    <div className='flex flex-col gap-0.5'>
      <span className='text-foreground font-mono text-[13px] tabular-nums'>
        {input.toLocaleString()} / {output.toLocaleString()}
      </span>
      {(cache.read > 0 || cache.write > 0) && (
        <span className='text-muted-foreground text-[11.5px] tabular-nums'>
          {cache.read > 0 && `${t('Cache')} ↓${cache.read.toLocaleString()}`}
          {cache.read > 0 && cache.write > 0 && ' '}
          {cache.write > 0 && `↑${cache.write.toLocaleString()}`}
        </span>
      )}
    </div>
  )
}

/** The charged amount; an error that cost nothing says so in words. */
export function LogCostCell(props: {
  log: UsageLog
  showBillingSource: boolean
}) {
  const { t } = useTranslation()
  const log = props.log
  if (!isDisplayableLogType(log.type)) return null
  if (isUnchargedError(log)) {
    return (
      <span className='text-muted-foreground text-[12.5px]'>
        {t('Not charged')}
      </span>
    )
  }
  // The upstream amount badge, flattened to plain figures for the calm table.
  return (
    <div className='[&_[data-slot=status-badge]]:h-auto [&_[data-slot=status-badge]]:border-0 [&_[data-slot=status-badge]]:bg-transparent [&_[data-slot=status-badge]]:p-0 [&_[data-slot=status-badge]]:font-mono [&_[data-slot=status-badge]]:text-[13px] [&_[data-slot=status-badge]]:font-normal'>
      <LogCostDisplay
        quota={log.quota}
        other={parseLogOther(log.other)}
        showBillingSource={props.showBillingSource}
      />
    </div>
  )
}

/** Opens the receipt drawer; the whole row does too, this is the keyboard path. */
export function LogDetailsTrigger(props: {
  log: UsageLog
  onOpen: (log: UsageLog) => void
}) {
  const { t } = useTranslation()
  return (
    <Button
      type='button'
      variant='ghost'
      size='icon-sm'
      aria-label={t('Log Details')}
      title={t('Click to view full details')}
      onClick={(event) => {
        event.stopPropagation()
        props.onOpen(props.log)
      }}
      className='text-muted-foreground hover:text-foreground'
    >
      <ChevronRight aria-hidden='true' className='size-4' />
    </Button>
  )
}
