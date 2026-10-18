import { describe, expect, it } from 'vitest'

import {
  callTotals,
  clockTime,
  createHealthLookup,
  emptyModelHealth,
  HEALTH_WINDOW_SLOTS,
  formatRate,
  hasHealthData,
  healthSlot,
  healthSlots,
  nowStatus,
  passRate,
  slotStatus,
  slotTimeRange,
  type ModelHealth,
} from '../model-health'

const health = (fields: Partial<ModelHealth>): ModelHealth => ({
  model_name: 'gpt-4o',
  calls: [0, 0, 0],
  call_ok: [0, 0, 0],
  checks: [0, 0, 0],
  passed: [0, 0, 0],
  avg_probe_ms: 300,
  last_check_at: 0,
  last_passed: true,
  now: { source: 'none', total: 0, ok: 0, at: 0 },
  ...fields,
})

describe('model health', () => {
  it('grades marks by their counts', () => {
    expect(slotStatus(0, 0)).toBe('none')
    expect(slotStatus(6, 6)).toBe('up')
    expect(slotStatus(6, 4)).toBe('partial')
    expect(slotStatus(6, 0)).toBe('down')
  })

  it('judges an hour by customer calls first, then by checks', () => {
    const h = health({
      calls: [0, 20, 0],
      call_ok: [0, 15, 0],
      checks: [6, 6, 0],
      passed: [6, 6, 0],
    })
    expect(healthSlot(h, 0, 100)).toEqual({
      start: 100,
      source: 'checks',
      total: 6,
      ok: 6,
      status: 'up',
    })
    expect(healthSlot(h, 1, 3700)).toEqual({
      start: 3700,
      source: 'calls',
      total: 20,
      ok: 15,
      status: 'partial',
    })
    expect(healthSlot(h, 2, 7300)).toEqual({
      start: 7300,
      source: 'none',
      total: 0,
      ok: 0,
      status: 'none',
    })
  })

  it('shows a failed hour of calls even when the checks passed', () => {
    const h = health({ calls: [3], call_ok: [0], checks: [6], passed: [6] })
    expect(healthSlot(h, 0, 0).status).toBe('down')
  })

  it('lays the slots out from the window start, one per hour', () => {
    const slots = healthSlots(
      health({
        calls: [0, 2],
        call_ok: [0, 2],
        checks: [1, 0],
        passed: [0, 0],
      }),
      7200,
      3600
    )
    expect(slots.map((slot) => [slot.start, slot.source, slot.status])).toEqual(
      [
        [7200, 'checks', 'down'],
        [10800, 'calls', 'up'],
      ]
    )
  })

  it('reads "now" from recent calls or the last check', () => {
    expect(nowStatus(health({})).status).toBe('none')
    expect(
      nowStatus(health({ now: { source: 'calls', total: 30, ok: 29, at: 9 } }))
    ).toEqual({ source: 'calls', status: 'partial', total: 30, ok: 29, at: 9 })
    expect(
      nowStatus(health({ now: { source: 'checks', total: 1, ok: 1, at: 5 } }))
        .status
    ).toBe('up')
    expect(
      nowStatus(health({ now: { source: 'checks', total: 1, ok: 0, at: 5 } }))
        .status
    ).toBe('down')
  })

  it('sums calls and checks over the window', () => {
    const h = health({
      calls: [3, 1],
      call_ok: [3, 0],
      checks: [3, 1],
      passed: [3, 0],
    })
    expect(callTotals(h)).toEqual({ total: 4, ok: 3 })
    expect(passRate(h)).toBe(75)
    expect(passRate(health({}))).toBeNull()
    expect(hasHealthData(health({}))).toBe(false)
    expect(hasHealthData(health({ calls: [1] }))).toBe(true)
  })

  it('rounds rates the way the success rate does', () => {
    expect(formatRate(100)).toBe('100')
    expect(formatRate(99.96)).toBe('100')
    expect(formatRate(99.5)).toBe('99.5')
    expect(formatRate(66.67)).toBe('67')
  })

  it('gives every model an entry once the summary has loaded', () => {
    expect(createHealthLookup(null).get('gpt-4o')).toBeUndefined()
    expect(createHealthLookup(undefined).get('gpt-4o')).toBeUndefined()

    const known = health({ checks: [1, 0, 0], passed: [1, 0, 0] })
    const lookup = createHealthLookup({
      window_start: 7200,
      window_end: 9000,
      slot_seconds: 3600,
      models: [known],
    })
    expect(lookup.get('gpt-4o')).toEqual({
      health: known,
      windowStart: 7200,
      slotSeconds: 3600,
    })

    const unknown = lookup.get('azure-only-model')
    expect(unknown?.windowStart).toBe(7200)
    expect(unknown?.health.model_name).toBe('azure-only-model')
    expect(unknown?.health.calls).toHaveLength(HEALTH_WINDOW_SLOTS)
    expect(unknown && hasHealthData(unknown.health)).toBe(false)
    expect(unknown?.health.now.source).toBe('none')
    expect(lookup.get('azure-only-model')).toBe(unknown)
  })

  it('builds an all-grey bar for a model without data', () => {
    const empty = emptyModelHealth('m')
    const slots = healthSlots(empty, 0, 3600)
    expect(slots).toHaveLength(24)
    expect(slots.every((slot) => slot.status === 'none')).toBe(true)
    expect(nowStatus(empty).status).toBe('none')
  })

  it('names times in the viewer time zone', () => {
    const start = new Date(2026, 9, 12, 14, 0, 0).getTime() / 1000
    expect(slotTimeRange(start, 3600)).toBe('14:00–15:00')
    expect(clockTime(start + 32 * 60)).toBe('14:32')
  })
})
