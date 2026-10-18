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
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { Table } from '@tanstack/react-table'
import {
  Eye,
  EyeOff,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTableViewOptions } from '@/components/data-table'
import { FoxFilterCombobox } from '@/components/fox/fox-filter-combobox'
import {
  FoxFilterSelect,
  type FoxFilterOption,
} from '@/components/fox/fox-filter-select'
import { FoxSegmented } from '@/components/fox/fox-segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { getApiKeys } from '@/features/keys/api'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { CompactDateTimeRangePicker } from '@/features/usage-logs/components/compact-date-time-range-picker'
import {
  useLogsViewScope,
  useUsageLogsContext,
} from '@/features/usage-logs/components/usage-logs-provider'
import {
  LOG_TYPE_ALL_VALUE,
  LOG_TYPE_FILTERS,
} from '@/features/usage-logs/constants'
import { getDefaultTimeRange } from '@/features/usage-logs/lib/utils'
import { getGroups } from '@/features/users/api'
import { getUserGroups } from '@/lib/api'
import { formatLogQuota } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { useLogStats } from '../hooks/use-log-stats'
import { HIDDEN_VALUE } from '../lib/log-facts'
import { detectPreset, rangeForPreset, type LogRangePreset } from '../lib/range'

const route = getRouteApi('/_authenticated/usage-logs/$section')

type LogsSearch = ReturnType<typeof route.useSearch>
type LogTypeValue = NonNullable<LogsSearch['type']>[number]
type AdvancedField = 'requestId' | 'upstreamRequestId' | 'username' | 'channel'
type AdvancedDraft = Record<AdvancedField, string>

/** "All" for the group select; a NUL prefix keeps it clear of real group names. */
const ALL_GROUPS = '\u0000all'

function singleLogType(value: LogsSearch['type']) {
  return Array.isArray(value) && value.length === 1
    ? value[0]
    : LOG_TYPE_ALL_VALUE
}

function SummaryItem(props: {
  label: string
  value: string
  strong?: boolean
  hint?: string
}) {
  return (
    <div title={props.hint} className='min-w-0'>
      <p className='text-muted-foreground text-[12px]'>{props.label}</p>
      <p
        className={cn(
          'tabular-nums',
          props.strong
            ? 'font-fox-serif text-fox-clay-ink text-[1.25rem] leading-tight font-semibold'
            : 'text-foreground text-[15px] leading-snug'
        )}
      >
        {props.value}
      </p>
    </div>
  )
}

/** Records, usage, RPM and TPM of the current filters, with the privacy eye. */
function LogsSummary(props: { records: number }) {
  const { t } = useTranslation()
  const { sensitiveVisible, setSensitiveVisible } = useUsageLogsContext()
  const { data: stats, isLoading } = useLogStats()
  const EyeIcon = sensitiveVisible ? Eye : EyeOff
  return (
    <div className='bg-card flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border px-5 py-3.5'>
      {isLoading ? (
        <Skeleton className='h-10 w-64 rounded-md' />
      ) : (
        <>
          <SummaryItem
            label={t('Records')}
            value={props.records.toLocaleString()}
          />
          <SummaryItem
            label={t('Usage')}
            value={
              sensitiveVisible
                ? formatLogQuota(stats?.quota || 0)
                : HIDDEN_VALUE
            }
            hint={t('Total charged for calls in this time range')}
            strong
          />
          <SummaryItem
            label='RPM'
            value={String(stats?.rpm || 0)}
            hint={t('Calls in the last minute')}
          />
          <SummaryItem
            label='TPM'
            value={(stats?.tpm || 0).toLocaleString()}
            hint={t('Tokens in the last minute')}
          />
        </>
      )}
      <Button
        type='button'
        variant='ghost'
        size='sm'
        onClick={() => setSensitiveVisible(!sensitiveVisible)}
        aria-pressed={!sensitiveVisible}
        className='text-muted-foreground hover:text-foreground ml-auto gap-1.5 text-[13px] font-normal'
      >
        <EyeIcon className='size-4' aria-hidden='true' />
        {sensitiveVisible ? t('Hide sensitive info') : t('Show sensitive info')}
      </Button>
    </div>
  )
}

/** Request ID, upstream ID and (for admins) user and channel, applied together. */
function MoreFilters(props: {
  search: LogsSearch
  isAdmin: boolean
  onApply: (draft: AdvancedDraft) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const applied: AdvancedDraft = {
    requestId: props.search.requestId || '',
    upstreamRequestId: props.search.upstreamRequestId || '',
    username: props.isAdmin ? props.search.username || '' : '',
    channel: props.isAdmin ? props.search.channel || '' : '',
  }
  const [draft, setDraft] = useState<AdvancedDraft>(applied)
  const count = Object.values(applied).filter(Boolean).length
  const fields: { id: AdvancedField; label: string; placeholder: string }[] = [
    {
      id: 'requestId',
      label: t('Request ID'),
      placeholder: t('Paste a request ID'),
    },
    {
      id: 'upstreamRequestId',
      label: t('Upstream Request ID'),
      placeholder: t('The request ID returned upstream'),
    },
  ]
  if (props.isAdmin) {
    fields.push(
      { id: 'username', label: t('Username'), placeholder: t('Username') },
      { id: 'channel', label: t('Channel ID'), placeholder: t('Channel ID') }
    )
  }
  const submit = (next: AdvancedDraft) => {
    setOpen(false)
    props.onApply(next)
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(applied)
        setOpen(next)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='outline'
            className={cn(
              'bg-card h-9 gap-1.5 rounded-full px-3.5 text-[13px] font-normal shadow-none',
              count > 0 &&
                'border-fox-clay/50 bg-fox-clay-soft text-fox-clay-ink hover:bg-fox-clay-soft hover:text-fox-clay-ink'
            )}
          />
        }
      >
        <SlidersHorizontal className='size-3.5' aria-hidden='true' />
        {t('More filters')}
        {count > 0 && <span className='tabular-nums'>· {count}</span>}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-[min(20rem,calc(100vw-2rem))] gap-3 p-3'
      >
        <form
          className='space-y-3'
          onSubmit={(event) => {
            event.preventDefault()
            submit(draft)
          }}
        >
          {fields.map((field) => (
            <div key={field.id} className='space-y-1'>
              <Label
                htmlFor={`fox-log-filter-${field.id}`}
                className='text-[12.5px] font-normal'
              >
                {field.label}
              </Label>
              <Input
                id={`fox-log-filter-${field.id}`}
                value={draft[field.id]}
                autoComplete='off'
                inputMode={field.id === 'channel' ? 'numeric' : undefined}
                placeholder={field.placeholder}
                className={cn(
                  'h-9 text-[13px]',
                  field.id !== 'username' && 'font-mono'
                )}
                onChange={(event) => {
                  const value =
                    field.id === 'channel'
                      ? event.target.value.replaceAll(/\D/g, '')
                      : event.target.value
                  setDraft((current) => ({ ...current, [field.id]: value }))
                }}
              />
            </div>
          ))}
          <div className='flex justify-end gap-2 pt-1'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() =>
                submit({
                  requestId: '',
                  upstreamRequestId: '',
                  username: '',
                  channel: '',
                })
              }
              disabled={count === 0}
            >
              {t('Clear')}
            </Button>
            <Button type='submit' size='sm'>
              {t('Apply')}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}

interface FoxCommonLogsFilterBarProps<TData> {
  table: Table<TData>
}

/**
 * Filters of the call logs in the approved FoxAPI layout: a summary strip,
 * then quick ranges and filter pills that apply as soon as they change.
 * Everything still lives in the URL, exactly as with the upstream bar.
 */
export function FoxCommonLogsFilterBar<TData>(
  props: FoxCommonLogsFilterBarProps<TData>
) {
  const { t } = useTranslation()
  const navigate = route.useNavigate()
  const queryClient = useQueryClient()
  const search = route.useSearch()
  const { isAdminView: isAdmin } = useLogsViewScope()
  const { sensitiveVisible } = useUsageLogsContext()
  const fetching = useIsFetching({ queryKey: ['logs'] }) > 0
  const [now, setNow] = useState(() => Date.now())
  const [defaultRange] = useState(() => getDefaultTimeRange())

  const apply = useCallback(
    (patch: Partial<LogsSearch>) => {
      setNow(Date.now())
      void navigate({
        search: (prev) => ({ ...prev, ...patch, page: 1 }),
      })
    },
    [navigate]
  )

  const { models } = usePricingData()
  const modelOptions = useMemo<FoxFilterOption[]>(
    () =>
      [...new Set(models.map((model) => model.model_name))]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => {
          const icon = resolveModelProvider(name)?.icon
          return {
            value: name,
            label: name,
            icon: icon ? (
              <span
                className='flex size-4 shrink-0 items-center justify-center'
                aria-hidden='true'
              >
                {getLobeIcon(icon, 14)}
              </span>
            ) : undefined,
          }
        }),
    [models]
  )

  const { data: keyNames = [] } = useQuery({
    queryKey: ['fox-log-key-names'],
    queryFn: async () => {
      const result = await getApiKeys({ p: 1, size: 100 })
      return [...new Set((result.data?.items ?? []).map((key) => key.name))]
    },
    staleTime: 60 * 1000,
  })
  const keyOptions = useMemo<FoxFilterOption[]>(
    () =>
      keyNames.filter(Boolean).map((name) => ({ value: name, label: name })),
    [keyNames]
  )

  const { data: adminGroups } = useQuery({
    queryKey: ['groups'],
    queryFn: async () => requireServerSuccess(await getGroups()),
    enabled: isAdmin,
  })
  const { data: userGroups } = useQuery({
    queryKey: ['user-groups'],
    queryFn: async () => requireServerSuccess(await getUserGroups()),
    enabled: !isAdmin,
  })
  const groupOptions = useMemo<FoxFilterOption[]>(() => {
    const ratios: Record<string, string> = {}
    const names = isAdmin
      ? (adminGroups?.data ?? [])
      : Object.entries(userGroups?.data ?? {}).map(([name, info]) => {
          if (info?.ratio != null) ratios[name] = `×${info.ratio}`
          return name
        })
    const list = names.filter((name) => name !== 'auto')
    if (search.group && !list.includes(search.group)) list.push(search.group)
    return [
      { value: ALL_GROUPS, label: t('All') },
      ...list.map((name) => ({ value: name, label: name, hint: ratios[name] })),
    ]
  }, [isAdmin, adminGroups, userGroups, search.group, t])

  const typeOptions = useMemo<FoxFilterOption[]>(
    () =>
      LOG_TYPE_FILTERS.map((type) => ({
        value: type.value,
        label: t(type.label),
        hint: type.deprecated ? t('Deprecated') : undefined,
      })),
    [t]
  )

  const preset = detectPreset(search.startTime, search.endTime, now)
  const presetOptions: { value: LogRangePreset; label: string }[] = [
    { value: 'today', label: t('Today') },
    { value: 'day', label: t('Last 24 hours') },
    { value: 'week', label: t('Last 7 days') },
    { value: 'month', label: t('Last 30 days') },
  ]
  const logType = singleLogType(search.type)
  const mask = (value: string) => (sensitiveVisible ? value : HIDDEN_VALUE)
  const advancedActive = [
    search.requestId,
    search.upstreamRequestId,
    isAdmin ? search.username : '',
    isAdmin ? search.channel : '',
  ].some(Boolean)
  const anyFilter =
    preset !== 'today' ||
    !!search.model ||
    !!search.token ||
    !!search.group ||
    logType !== LOG_TYPE_ALL_VALUE ||
    advancedActive

  const choosePreset = (value: LogRangePreset) => {
    if (value === 'custom') return
    if (value === 'today') {
      apply({ startTime: undefined, endTime: undefined })
      return
    }
    const range = rangeForPreset(value, Date.now())
    apply({ startTime: range.start, endTime: range.end })
  }

  return (
    <div className='flex min-w-0 flex-col gap-3'>
      <LogsSummary records={props.table.getRowCount()} />
      <div className='flex min-w-0 flex-wrap items-center gap-2'>
        <FoxSegmented
          aria-label={t('Time range')}
          size='sm'
          value={preset}
          options={presetOptions}
          onValueChange={choosePreset}
        />
        <CompactDateTimeRangePicker
          start={
            search.startTime ? new Date(search.startTime) : defaultRange.start
          }
          end={search.endTime ? new Date(search.endTime) : defaultRange.end}
          onChange={(range) =>
            apply({
              startTime: range.start?.getTime(),
              endTime: range.end?.getTime(),
            })
          }
          className={cn(
            'bg-card h-9 w-auto max-w-full shrink-0 rounded-full px-3 text-[13px] shadow-none',
            preset !== 'custom' && 'size-9 justify-center px-0 [&>span]:hidden',
            preset === 'custom' &&
              'border-fox-clay/50 bg-fox-clay-soft text-fox-clay-ink'
          )}
        />
        <FoxFilterCombobox
          label={t('Model')}
          value={search.model || ''}
          options={modelOptions}
          allLabel={t('All')}
          searchPlaceholder={t('Search models')}
          allowCustom
          onValueChange={(value) => apply({ model: value || undefined })}
          className='max-w-[17rem]'
        />
        <FoxFilterCombobox
          label={t('Key')}
          value={search.token || ''}
          displayValue={search.token ? mask(search.token) : undefined}
          options={keyOptions}
          allLabel={t('All')}
          searchPlaceholder={t('Search...')}
          allowCustom
          onValueChange={(value) => apply({ token: value || undefined })}
          className='max-w-[14rem]'
        />
        <FoxFilterSelect
          label={t('Group')}
          value={search.group || ALL_GROUPS}
          displayValue={search.group ? mask(search.group) : undefined}
          allValue={ALL_GROUPS}
          options={groupOptions}
          onValueChange={(value) =>
            apply({ group: value === ALL_GROUPS ? undefined : value })
          }
        />
        <FoxFilterSelect
          label={t('Type')}
          value={logType}
          allValue={LOG_TYPE_ALL_VALUE}
          options={typeOptions}
          onValueChange={(value) =>
            apply({
              type:
                value === LOG_TYPE_ALL_VALUE
                  ? undefined
                  : [value as LogTypeValue],
            })
          }
        />
        <MoreFilters
          key={isAdmin ? 'admin' : 'self'}
          search={search}
          isAdmin={isAdmin}
          onApply={(draft) =>
            apply({
              requestId: draft.requestId.trim() || undefined,
              upstreamRequestId: draft.upstreamRequestId.trim() || undefined,
              username: draft.username.trim() || undefined,
              channel: draft.channel.trim() || undefined,
            })
          }
        />
        {anyFilter && (
          <Button
            type='button'
            variant='link'
            size='sm'
            className='text-fox-clay-ink h-9 gap-1 px-1 text-[13px]'
            onClick={() =>
              void navigate({
                search: (prev) => ({ page: 1, pageSize: prev.pageSize }),
              })
            }
          >
            <RotateCcw className='size-3.5' aria-hidden='true' />
            {t('Reset')}
          </Button>
        )}
        <div className='ml-auto flex items-center gap-1.5'>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Refresh')}
            title={t('Refresh')}
            disabled={fetching}
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: ['logs'] })
              void queryClient.invalidateQueries({
                queryKey: ['usage-logs-stats'],
              })
            }}
          >
            <RotateCw
              className={cn('size-4', fetching && 'animate-spin')}
              aria-hidden='true'
            />
          </Button>
          {/* Column choices only matter for the table; phones get the list. */}
          <div className='max-md:hidden'>
            <DataTableViewOptions table={props.table} />
          </div>
        </div>
      </div>
    </div>
  )
}
