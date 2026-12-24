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
import { useRef, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import {
  sideDrawerContentClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
import { Stamp, type StampTone } from '@/components/fox/stamp'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { BILLING_PRICING_VARS } from '@/features/pricing/lib/billing-expr'
import { DetailsDialog } from '@/features/usage-logs/components/dialogs/details-dialog'
import { useUsageLogsContext } from '@/features/usage-logs/components/usage-logs-provider'
import { LOG_TYPE_ENUM } from '@/features/usage-logs/constants'
import type { UsageLog } from '@/features/usage-logs/data/schema'
import {
  isViolationFeeLog,
  parseLogOther,
  renderAuditContent,
  renderLogContent,
} from '@/features/usage-logs/lib/format'
import {
  buildBillingRows,
  buildTokenRows,
  isTieredBillingLog,
} from '@/features/usage-logs/lib/log-detail-rows'
import {
  getLogTypeConfig,
  isDisplayableLogType,
  isTimingLogType,
} from '@/features/usage-logs/lib/utils'
import type { LogOtherData } from '@/features/usage-logs/types'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import {
  formatLogQuota,
  formatTimestampRelative,
  formatTimestampToDate,
  formatUseTime,
} from '@/lib/format'
import { cn } from '@/lib/utils'

import { HIDDEN_VALUE, isUnchargedError, logGroupText } from '../lib/log-facts'
import { LogModelName, LogTypePill } from './log-cells'

type TFn = ReturnType<typeof useTranslation>['t']

interface LogReceiptSheetProps {
  log: UsageLog | null
  open: boolean
  onOpenChange: (open: boolean) => void
  isAdmin: boolean
  isRoot: boolean
}

function receiptStamp(
  log: UsageLog,
  other: ReturnType<typeof parseLogOther>,
  t: TFn
): { text: string; tone: StampTone } {
  if (other?.empty_failure) {
    return { text: t(getLogTypeConfig(log.type, other).label), tone: 'kraft' }
  }
  if (log.type === LOG_TYPE_ENUM.CONSUME) {
    return { text: t('Settled'), tone: 'olive' }
  }
  if (log.type === LOG_TYPE_ENUM.ERROR) {
    if (log.quota) return { text: t('Failed'), tone: 'danger' }
    return { text: t('Not charged'), tone: 'gray' }
  }
  if (log.type === LOG_TYPE_ENUM.REFUND) {
    return { text: t('Refunded'), tone: 'kraft' }
  }
  if (log.type === LOG_TYPE_ENUM.TOPUP) {
    return { text: t('Credited'), tone: 'olive' }
  }
  return { text: t(getLogTypeConfig(log.type, other).label), tone: 'gray' }
}

/** One "label ······ value" line of the receipt. */
function ReceiptRow(props: {
  label: string
  children: ReactNode
  mono?: boolean
  copy?: string
}) {
  return (
    <div className='flex items-baseline py-[5px] text-[13px]'>
      <dt className='text-muted-foreground shrink-0'>{props.label}</dt>
      <span className='fox-leader' aria-hidden='true' />
      <dd
        className={cn(
          'text-foreground min-w-0 text-right [overflow-wrap:anywhere]',
          props.mono && 'font-mono text-[12.5px] tabular-nums'
        )}
      >
        {props.children}
      </dd>
      {props.copy && (
        <CopyButton
          value={props.copy}
          className='-my-1 ml-1 size-6 self-center'
          iconClassName='size-3.5'
        />
      )}
    </div>
  )
}

function ReceiptSection(props: { title?: string; children: ReactNode }) {
  return (
    <div className='border-fox-line-strong mt-3 border-t border-dashed pt-3'>
      {props.title && (
        <p className='text-muted-foreground mb-1 text-[12.5px]'>
          {props.title}
        </p>
      )}
      <dl>{props.children}</dl>
    </div>
  )
}

/** Who, where and which key: the identifiers of a log. */
function IdentityRows(props: {
  log: UsageLog
  other: LogOtherData | null
  isAdmin: boolean
}) {
  const { t } = useTranslation()
  const { sensitiveVisible } = useUsageLogsContext()
  const log = props.log
  const mask = (value: string) => (sensitiveVisible ? value : HIDDEN_VALUE)
  const group = logGroupText(log)
  const useChannel = props.other?.admin_info?.use_channel ?? []
  const retryChain =
    Array.isArray(useChannel) && useChannel.length > 1
      ? useChannel.map(String).join(' → ')
      : ''
  const channel = [`#${log.channel}`, log.channel_name]
    .filter(Boolean)
    .join(' ')
  return (
    <ReceiptSection>
      {log.request_id && (
        <ReceiptRow label={t('Request ID')} mono copy={log.request_id}>
          {log.request_id}
        </ReceiptRow>
      )}
      {log.upstream_request_id && (
        <ReceiptRow
          label={t('Upstream Request ID')}
          mono
          copy={log.upstream_request_id}
        >
          {log.upstream_request_id}
        </ReceiptRow>
      )}
      {log.token_name && (
        <ReceiptRow label={t('Key')}>{mask(log.token_name)}</ReceiptRow>
      )}
      {group && (
        <ReceiptRow label={t('Group')} mono>
          {mask(group)}
        </ReceiptRow>
      )}
      {log.ip && (
        <ReceiptRow label={t('IP Address')} mono>
          {mask(log.ip)}
        </ReceiptRow>
      )}
      {props.isAdmin && log.channel > 0 && (
        <ReceiptRow label={t('Channel')} mono>
          {sensitiveVisible ? channel : `#${log.channel}`}
        </ReceiptRow>
      )}
      {props.isAdmin && retryChain && (
        <ReceiptRow label={t('Retry Chain')} mono>
          {retryChain}
        </ReceiptRow>
      )}
      {props.isAdmin && log.username && (
        <ReceiptRow label={t('User')}>{mask(log.username)}</ReceiptRow>
      )}
    </ReceiptSection>
  )
}

/** Stream mode, first token and total time, then the token counts. */
function UsageRows(props: { log: UsageLog; other: LogOtherData | null }) {
  const { t } = useTranslation()
  const log = props.log
  const other = props.other
  const timing = isTimingLogType(log.type)
  const tokenRows = buildTokenRows(log, other ?? {}, t)
  const billable = other?.billing_tokens
  const billableRows = billable
    ? BILLING_PRICING_VARS.flatMap((variable) => {
        const count = billable[variable.key]
        if (count === undefined || !Number.isFinite(count)) return []
        return [
          { label: t(variable.shortLabel), value: count.toLocaleString() },
        ]
      })
    : []
  if (!timing && tokenRows.length === 0) return null
  let mode = log.is_stream ? t('Streaming') : t('Not streamed')
  if (other?.is_task) mode = other.task_sync ? t('Sync') : t('Async')
  return (
    <>
      <ReceiptSection>
        {timing && <ReceiptRow label={t('Mode')}>{mode}</ReceiptRow>}
        {timing && log.is_stream && other?.frt != null && other.frt > 0 && (
          <ReceiptRow label={t('First token')} mono>
            {formatUseTime(other.frt / 1000)}
          </ReceiptRow>
        )}
        {timing && log.use_time > 0 && (
          <ReceiptRow label={t('Response Time')} mono>
            {formatUseTime(log.use_time)}
          </ReceiptRow>
        )}
        {tokenRows.map((row) => (
          <ReceiptRow key={row.label} label={row.label} mono>
            {row.value}
          </ReceiptRow>
        ))}
      </ReceiptSection>
      {billableRows.length > 0 && (
        <ReceiptSection title={t('Billable token breakdown')}>
          {billableRows.map((row) => (
            <ReceiptRow key={row.label} label={row.label} mono>
              {row.value}
            </ReceiptRow>
          ))}
        </ReceiptSection>
      )}
    </>
  )
}

function BillingRows(props: { other: LogOtherData; isAdmin: boolean }) {
  const { t } = useTranslation()
  const { rows, usageFacts } = buildBillingRows(props.other, props.isAdmin, t)
  if (rows.length === 0 && usageFacts.length === 0) return null
  return (
    <>
      <ReceiptSection title={t('Billing Details')}>
        {rows.map((row) => (
          <ReceiptRow key={row.label} label={row.label} mono>
            {row.value}
          </ReceiptRow>
        ))}
      </ReceiptSection>
      {usageFacts.length > 0 && (
        <ReceiptSection title={t('Usage parameters')}>
          {usageFacts.map(([key, value]) => (
            <ReceiptRow key={key} label={key} mono>
              {String(value)}
            </ReceiptRow>
          ))}
        </ReceiptSection>
      )}
    </>
  )
}

function ReceiptTotal(props: { log: UsageLog }) {
  const { t } = useTranslation()
  const { sensitiveVisible } = useUsageLogsContext()
  const log = props.log
  const credit =
    log.type === LOG_TYPE_ENUM.REFUND || log.type === LOG_TYPE_ENUM.TOPUP
  if (log.type !== LOG_TYPE_ENUM.CONSUME && !(credit && log.quota > 0)) {
    return null
  }
  let label = t('Total')
  if (log.type === LOG_TYPE_ENUM.REFUND) label = t('Refund')
  if (log.type === LOG_TYPE_ENUM.TOPUP) label = t('Top-up')
  const amount = formatLogQuota(log.quota)
  return (
    <div className='border-foreground/80 mt-4 flex items-end justify-between gap-3 border-t-2 pt-3'>
      <span className='font-fox-serif text-foreground text-[1.1rem] font-semibold'>
        {label}
      </span>
      <span
        className={cn(
          'font-fox-serif text-[1.7rem] leading-none font-semibold tabular-nums',
          credit ? 'text-fox-olive-ink' : 'text-fox-clay-ink'
        )}
      >
        {sensitiveVisible ? `${credit ? '+' : ''}${amount}` : HIDDEN_VALUE}
      </span>
    </div>
  )
}

function ErrorCallout(props: { log: UsageLog }) {
  const { t } = useTranslation()
  const message = props.log.content || t('Error')
  return (
    <div className='bg-destructive/[0.07] mt-4 rounded-xl px-3.5 py-3'>
      <div className='flex items-center justify-between gap-2'>
        <p className='text-destructive text-[12.5px]'>{t('Error message')}</p>
        {props.log.content && (
          <CopyButton
            value={props.log.content}
            className='-my-1 size-6'
            iconClassName='size-3.5'
          />
        )}
      </div>
      <p className='text-foreground mt-1 font-mono text-[12.5px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap'>
        {message}
      </p>
      {isUnchargedError(props.log) && (
        <p className='text-muted-foreground mt-2 text-[12.5px] leading-relaxed'>
          {t(
            'This call did not succeed, so it was not charged. If it happens once, just try again; if it keeps failing, send the request ID to support.'
          )}
        </p>
      )}
    </div>
  )
}

function ReceiptBody(props: {
  log: UsageLog
  isAdmin: boolean
  isRoot: boolean
  bodyRef: RefObject<HTMLDivElement | null>
}) {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()
  const log = props.log
  const other = parseLogOther(log.other)
  const failed = log.type === LOG_TYPE_ENUM.ERROR
  const isCall = log.type === LOG_TYPE_ENUM.CONSUME || failed
  const stamp = receiptStamp(log, other, t)
  const siteName = (status?.system_name as string | undefined) || 'New API'
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const auditText = renderAuditContent(other, t)
  const localizedContent = renderLogContent(other, t)
  // Same text the details body prints under "Content".
  const contentText =
    (log.type === LOG_TYPE_ENUM.TOPUP ? auditText : null) ??
    localizedContent ??
    log.content ??
    ''
  const showModel = isDisplayableLogType(log.type) && !!log.model_name
  const headline =
    auditText ||
    localizedContent ||
    log.content ||
    t(getLogTypeConfig(log.type, other).label)
  const omitContent = failed || (!showModel && headline === contentText)
  const showBilling =
    log.type === LOG_TYPE_ENUM.CONSUME &&
    other != null &&
    !isViolationFeeLog(other)

  return (
    <>
      <SheetHeader className={sideDrawerHeaderClassName('pr-12')}>
        <SheetTitle className='font-fox-serif text-foreground text-xl font-semibold'>
          {isCall ? t('Call details') : t('Log Details')}
        </SheetTitle>
        <SheetDescription className='tabular-nums'>
          {formatTimestampToDate(log.created_at)} ·{' '}
          {formatTimestampRelative(log.created_at, 'seconds', locale)}
        </SheetDescription>
      </SheetHeader>
      <div
        ref={props.bodyRef}
        tabIndex={-1}
        className='flex-1 overflow-y-auto overscroll-contain px-4 py-5 outline-none sm:px-6'
      >
        <div className='fox-drop-paper'>
          <div className='fox-receipt-edge bg-fox-receipt rounded-t-2xl px-5 pt-5 pb-9'>
            <div className='flex items-start justify-between gap-3'>
              <div className='min-w-0 flex-1 pt-1'>
                {showModel ? (
                  <div className='text-[15px]'>
                    <LogModelName log={log} size='md' />
                  </div>
                ) : (
                  <p className='text-foreground text-[15px] leading-snug [overflow-wrap:anywhere]'>
                    {headline}
                  </p>
                )}
                <div className='mt-1.5'>
                  <LogTypePill type={log.type} />
                </div>
              </div>
              <Stamp
                text={stamp.text}
                tone={stamp.tone}
                caption={siteName}
                size={72}
              />
            </div>
            {failed && <ErrorCallout log={log} />}
            <IdentityRows log={log} other={other} isAdmin={props.isAdmin} />
            <UsageRows log={log} other={other} />
            {showBilling && other && (
              <BillingRows other={other} isAdmin={props.isAdmin} />
            )}
            <ReceiptTotal log={log} />
          </div>
        </div>
        <div className='mt-5'>
          <DetailsDialog
            log={log}
            isAdmin={props.isAdmin}
            isRoot={props.isRoot}
            open
            onOpenChange={() => {}}
            bare
            omitSummary
            omitContent={omitContent}
          />
        </div>
      </div>
    </>
  )
}

/** The receipt-style drawer a call log opens into. */
export function LogReceiptSheet(props: LogReceiptSheetProps) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const wide = props.log ? isTieredBillingLog(props.log) : false
  return (
    <Sheet
      open={props.open && props.log != null}
      onOpenChange={props.onOpenChange}
    >
      <SheetContent
        side='right'
        className={sideDrawerContentClassName(
          wide ? 'sm:max-w-3xl' : 'sm:max-w-[35rem]'
        )}
        // Pointer opens focus the body so no copy button lights up its
        // tooltip; keyboard opens keep the first-tabbable focus.
        initialFocus={(type) => (type === 'keyboard' ? true : bodyRef.current)}
      >
        {props.log && (
          <ReceiptBody
            log={props.log}
            isAdmin={props.isAdmin}
            isRoot={props.isRoot}
            bodyRef={bodyRef}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
