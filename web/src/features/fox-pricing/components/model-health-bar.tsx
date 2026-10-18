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
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { ModelHealthEntry } from '../hooks/use-model-health-map'
import {
  clockTime,
  healthSlots,
  nowStatus,
  slotTimeRange,
  type HealthSlot,
  type SlotStatus,
} from '../lib/model-health'

const STATUS_COLOR: Record<SlotStatus, string> = {
  up: 'bg-fox-olive',
  partial: 'bg-fox-kraft',
  down: 'bg-destructive',
  none: 'bg-muted-foreground/20',
}

function getSlotDescription(
  slot: HealthSlot,
  t: ReturnType<typeof useTranslation>['t']
): string {
  if (slot.source === 'calls') {
    return t('Calls: {{ok}} of {{total}} succeeded', {
      ok: slot.ok,
      total: slot.total,
    })
  }
  if (slot.source === 'checks') {
    return t('No calls; checks passed: {{ok}} of {{total}}', {
      ok: slot.ok,
      total: slot.total,
    })
  }
  return t('No calls or checks')
}

function slotTitle(
  slot: HealthSlot,
  slotSeconds: number,
  t: ReturnType<typeof useTranslation>['t']
): string {
  const time = slotTimeRange(slot.start, slotSeconds)
  return `${time} · ${getSlotDescription(slot, t)}`
}

function getNowTitle(
  now: ReturnType<typeof nowStatus>,
  t: ReturnType<typeof useTranslation>['t']
): string {
  if (now.source === 'calls') {
    return t(
      'Now: {{ok}} of {{total}} calls in the last 15 minutes succeeded',
      {
        ok: now.ok,
        total: now.total,
      }
    )
  }
  if (now.source === 'checks') {
    if (now.status === 'up') {
      return t('Now: no recent calls; the check at {{time}} passed', {
        time: clockTime(now.at),
      })
    }
    return t('Now: no recent calls; the check at {{time}} failed', {
      time: clockTime(now.at),
    })
  }
  return t('Now: no recent calls or checks')
}

/**
 * Status indicator for a model. The leading dot reflects the present (recent
 * calls or latest check). The 24 bars each represent one hour (oldest on the
 * left): hours with customer calls show call outcomes; hours without calls
 * show scheduled check results.
 */
export function ModelHealthBar(props: {
  entry: ModelHealthEntry
  className?: string
}) {
  const { t } = useTranslation()
  const now = nowStatus(props.entry.health)
  const slots = healthSlots(
    props.entry.health,
    props.entry.windowStart,
    props.entry.slotSeconds
  )
  const nowTitle = getNowTitle(now, t)
  const barLabel = t(
    'Last 24 hours, one bar per hour: customer calls, or scheduled checks when nobody called'
  )

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5',
        props.className
      )}
    >
      <span
        role='img'
        aria-label={nowTitle}
        title={nowTitle}
        data-now-status={now.status}
        className={cn(
          'inline-block size-2 rounded-full',
          STATUS_COLOR[now.status]
        )}
      />
      <span
        role='img'
        aria-label={barLabel}
        data-health-bar=''
        className='inline-flex h-3.5 items-stretch gap-px'
      >
        {slots.map((slot) => (
          <span
            key={slot.start}
            title={slotTitle(slot, props.entry.slotSeconds, t)}
            data-slot-status={slot.status}
            data-slot-source={slot.source}
            className={cn('w-[2px] rounded-[1px]', STATUS_COLOR[slot.status])}
          />
        ))}
      </span>
    </span>
  )
}
