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

import {
  formatLatency,
  formatThroughput,
  getSuccessRateLevel,
  type SuccessRateLevel,
} from '@/features/performance-metrics/lib/format'
import type { ModelPerfBadgeData } from '@/features/pricing/components/model-perf-badge'
import { cn } from '@/lib/utils'

import type { ModelHealthEntry } from '../hooks/use-model-health-map'
import { callTotals, formatRate, passRate } from '../lib/model-health'
import { ModelHealthBar } from './model-health-bar'

// Warm stand-ins for the upstream emerald/amber/red grading.
const LEVEL_DOT: Record<SuccessRateLevel, string> = {
  excellent: 'bg-fox-olive',
  good: 'bg-fox-olive/80',
  warning: 'bg-fox-kraft',
  critical: 'bg-destructive',
  unknown: 'bg-muted-foreground/50',
}

function hasRate(rate: number | undefined): rate is number {
  return rate != null && Number.isFinite(rate) && rate >= 0 && rate <= 100
}

/**
 * Health display in five cases in order:
 * 1. Has perf success rate: status bar (or dot) + success rate, then latency and speed.
 * 2. Has health calls but no perf: status bar + success rate from calls.
 * 3. No calls, has check rate: status bar + checks passed rate.
 * 4. Has bar but neither calls nor checks: bar only, no accompanying text.
 * 5. No bar: "No performance data yet".
 */
export function ModelPerfLine(props: {
  perf: ModelPerfBadgeData | undefined
  health?: ModelHealthEntry
  className?: string
}) {
  const { t } = useTranslation()
  const perf = props.perf
  const health = props.health
  const bar = health ? <ModelHealthBar entry={health} /> : null

  // 1. perf has a valid success rate
  if (perf && hasRate(perf.success_rate)) {
    const latency = formatLatency(perf.avg_latency_ms)
    const speed = formatThroughput(perf.avg_tps)
    const level = getSuccessRateLevel(perf.success_rate)
    return (
      <div
        className={cn(
          'text-muted-foreground text-[12.5px] leading-5 tabular-nums',
          props.className
        )}
      >
        <p className='flex flex-wrap items-center gap-x-2 gap-y-1'>
          {bar ?? (
            <span
              aria-hidden
              className={cn(
                'inline-block size-1.5 rounded-full',
                LEVEL_DOT[level]
              )}
            />
          )}
          <span title={t('Performance metrics for the last 24 hours')}>
            {t('Success rate')}{' '}
            <span className='text-foreground'>
              {perf.success_rate.toFixed(perf.success_rate >= 99.95 ? 0 : 1)}%
            </span>
          </span>
        </p>
        <p title={t('Performance metrics for the last 24 hours')}>
          {t('Latency')} {latency}
          {speed !== '—' && <> · {speed}</>}
        </p>
      </div>
    )
  }

  // 2. No perf rate, but has bar and customer calls exist
  if (health && bar) {
    const calls = callTotals(health.health)
    if (calls.total > 0) {
      const rate = (calls.ok / calls.total) * 100
      return (
        <div
          className={cn(
            'text-muted-foreground text-[12.5px] leading-5 tabular-nums',
            props.className
          )}
        >
          <p className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            {bar}
            <span>
              {t('Success rate')}{' '}
              <span className='text-foreground'>{formatRate(rate)}%</span>
            </span>
          </p>
        </div>
      )
    }

    // 3. No calls, has bar and scheduled checks exist
    const checkRate = passRate(health.health)
    if (checkRate !== null) {
      return (
        <div
          className={cn(
            'text-muted-foreground text-[12.5px] leading-5 tabular-nums',
            props.className
          )}
        >
          <p className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            {bar}
            <span>
              {t('Checks passed')}{' '}
              <span className='text-foreground'>{formatRate(checkRate)}%</span>
            </span>
          </p>
        </div>
      )
    }

    // 4. Has bar, but neither calls nor checks
    return (
      <div
        className={cn(
          'text-muted-foreground text-[12.5px] leading-5 tabular-nums',
          props.className
        )}
      >
        <p className='flex flex-wrap items-center gap-x-2 gap-y-1'>{bar}</p>
      </div>
    )
  }

  // 5. No bar
  return (
    <span
      className={cn('text-muted-foreground text-[12.5px]', props.className)}
    >
      {t('No performance data yet')}
    </span>
  )
}
