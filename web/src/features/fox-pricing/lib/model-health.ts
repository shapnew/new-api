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
/**
 * Last-24-hour model status served by /api/model-health/summary. Each slot is
 * one hour. An hour with customer calls is judged by those calls (the same
 * counted calls as the success rate: upstream errors count, the customer's
 * own mistakes do not). An hour without calls falls back to scheduled channel
 * tests (lightweight or real): a check passes when at least one enabled
 * channel serving the model passed that round.
 */

export type HealthSource = 'calls' | 'checks' | 'none'

export type NowStatus = {
  source: HealthSource
  /** Calls in the last 15 minutes, or 1 for the last check. */
  total: number
  ok: number
  /** Unix seconds: now for calls, the check time for checks. */
  at: number
}

export type ModelHealth = {
  model_name: string
  /** Every array holds one entry per hourly slot, oldest first. */
  calls: number[]
  call_ok: number[]
  checks: number[]
  passed: number[]
  avg_probe_ms: number
  last_check_at: number
  last_passed: boolean
  now: NowStatus
}

export type ModelHealthSummary = {
  window_start: number
  window_end: number
  slot_seconds: number
  models: ModelHealth[]
}

/** Hourly slots in the bar; the backend always sends this many. */
export const HEALTH_WINDOW_SLOTS = 24

/** One model's bar together with the window it is drawn in. */
export type HealthEntry = {
  health: ModelHealth
  windowStart: number
  slotSeconds: number
}

/** A model with neither calls nor checks in the window: an all-grey bar. */
export function emptyModelHealth(modelName: string): ModelHealth {
  const zeros = () => Array.from({ length: HEALTH_WINDOW_SLOTS }, () => 0)
  return {
    model_name: modelName,
    calls: zeros(),
    call_ok: zeros(),
    checks: zeros(),
    passed: zeros(),
    avg_probe_ms: 0,
    last_check_at: 0,
    last_passed: false,
    now: { source: 'none', total: 0, ok: 0, at: 0 },
  }
}

/**
 * Looks up a model's bar. Once the summary has loaded, every model gets an
 * entry (all grey when the summary does not mention it); without a summary
 * (still loading, or a backend without the endpoint) there is none. The same
 * name always returns the same object, so memoized rows do not re-render.
 */
export function createHealthLookup(
  summary: ModelHealthSummary | null | undefined
): { get: (modelName: string) => HealthEntry | undefined } {
  const entries = new Map<string, HealthEntry>()
  if (!summary) return { get: () => undefined }
  const window = {
    windowStart: summary.window_start,
    slotSeconds: summary.slot_seconds,
  }
  for (const health of summary.models ?? []) {
    entries.set(health.model_name, { health, ...window })
  }
  return {
    get: (modelName) => {
      const found = entries.get(modelName)
      if (found) return found
      const empty = { health: emptyModelHealth(modelName), ...window }
      entries.set(modelName, empty)
      return empty
    },
  }
}

export type SlotStatus = 'up' | 'partial' | 'down' | 'none'

export type HealthSlot = {
  /** Slot start, unix seconds. */
  start: number
  source: HealthSource
  /** Calls, or checks when the hour had no calls. */
  total: number
  /** Successful calls, or passed checks. */
  ok: number
  status: SlotStatus
}

export function slotStatus(total: number, ok: number): SlotStatus {
  if (!(total > 0)) return 'none'
  if (ok >= total) return 'up'
  if (ok <= 0) return 'down'
  return 'partial'
}

function at(series: number[] | undefined, index: number): number {
  return series?.[index] ?? 0
}

/** One slot: calls first, then checks, otherwise nothing. */
export function healthSlot(
  health: ModelHealth,
  index: number,
  start: number
): HealthSlot {
  const calls = at(health.calls, index)
  if (calls > 0) {
    const ok = at(health.call_ok, index)
    return {
      start,
      source: 'calls',
      total: calls,
      ok,
      status: slotStatus(calls, ok),
    }
  }
  const checks = at(health.checks, index)
  if (checks > 0) {
    const ok = at(health.passed, index)
    return {
      start,
      source: 'checks',
      total: checks,
      ok,
      status: slotStatus(checks, ok),
    }
  }
  return { start, source: 'none', total: 0, ok: 0, status: 'none' }
}

export function healthSlots(
  health: ModelHealth,
  windowStart: number,
  slotSeconds: number
): HealthSlot[] {
  const length = Math.max(health.calls?.length ?? 0, health.checks?.length ?? 0)
  return Array.from({ length }, (_, index) =>
    healthSlot(health, index, windowStart + index * slotSeconds)
  )
}

/** "Can this model be called right now", graded like a slot. */
export function nowStatus(health: ModelHealth): {
  source: HealthSource
  status: SlotStatus
  total: number
  ok: number
  at: number
} {
  const now = health.now
  if (!now || now.source === 'none' || !(now.total > 0)) {
    return { source: 'none', status: 'none', total: 0, ok: 0, at: 0 }
  }
  return {
    source: now.source,
    status: slotStatus(now.total, now.ok),
    total: now.total,
    ok: now.ok,
    at: now.at,
  }
}

function sum(series: number[] | undefined): number {
  return (series ?? []).reduce((total, value) => total + value, 0)
}

/** Customer calls over the window (the success rate covers the same calls). */
export function callTotals(health: ModelHealth): { total: number; ok: number } {
  return { total: sum(health.calls), ok: sum(health.call_ok) }
}

/** Share of passed checks over the window, 0-100; null without checks. */
export function passRate(health: ModelHealth): number | null {
  const checks = sum(health.checks)
  if (checks <= 0) return null
  return (sum(health.passed) / checks) * 100
}

/** Whether the bar has anything to show. */
export function hasHealthData(health: ModelHealth): boolean {
  return sum(health.calls) > 0 || sum(health.checks) > 0
}

/** Whole-number percent; one decimal only between 99 and 100 (e.g. 99.5). */
export function formatRate(rate: number): string {
  if (rate >= 99.95 || rate < 99) return String(Math.round(rate))
  return rate.toFixed(1)
}

function clock(date: Date): string {
  return [date.getHours(), date.getMinutes()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

/** "14:32" in the viewer's time zone. */
export function clockTime(unixSeconds: number): string {
  return clock(new Date(unixSeconds * 1000))
}

/** "14:00–15:00" in the viewer's time zone. */
export function slotTimeRange(start: number, slotSeconds: number): string {
  return `${clockTime(start)}–${clockTime(start + slotSeconds)}`
}
