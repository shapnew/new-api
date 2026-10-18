import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { ModelHealthEntry } from '../../hooks/use-model-health-map'
import {
  clockTime,
  slotTimeRange,
  type ModelHealth,
} from '../../lib/model-health'
import { ModelHealthBar } from '../model-health-bar'
import { ModelPerfLine } from '../model-perf-line'

const START = new Date(2026, 9, 11, 16, 0, 0).getTime() / 1000

function entry(fields: Partial<ModelHealth>): ModelHealthEntry {
  const zeros = () => Array.from({ length: 24 }, () => 0)
  return {
    windowStart: START,
    slotSeconds: 3600,
    health: {
      model_name: 'gpt-4o',
      calls: zeros(),
      call_ok: zeros(),
      checks: zeros(),
      passed: zeros(),
      avg_probe_ms: 0,
      last_check_at: 0,
      last_passed: false,
      now: { source: 'none', total: 0, ok: 0, at: 0 },
      ...fields,
    },
  }
}

function series(values: Record<number, number>) {
  return Array.from({ length: 24 }, (_, index) => values[index] ?? 0)
}

function slots(container: HTMLElement) {
  return [
    ...container.querySelectorAll('[data-health-bar] > [data-slot-status]'),
  ]
}

describe('ModelHealthBar', () => {
  it('draws 24 hourly marks: calls first, checks when nobody called', () => {
    const { container } = render(
      <ModelHealthBar
        entry={entry({
          calls: series({ 22: 20, 23: 3 }),
          call_ok: series({ 22: 18, 23: 0 }),
          checks: series({ 0: 6, 23: 6 }),
          passed: series({ 0: 6, 23: 6 }),
        })}
      />
    )
    const marks = slots(container)
    expect(marks).toHaveLength(24)
    expect(marks[0].getAttribute('data-slot-status')).toBe('up')
    expect(marks[0].getAttribute('title')).toBe(
      `${slotTimeRange(START, 3600)} · No calls; checks passed: 6 of 6`
    )
    expect(marks[1].getAttribute('data-slot-status')).toBe('none')
    expect(marks[1].getAttribute('title')).toBe(
      `${slotTimeRange(START + 3600, 3600)} · No calls or checks`
    )
    expect(marks[22].getAttribute('data-slot-status')).toBe('partial')
    expect(marks[22].getAttribute('title')).toBe(
      `${slotTimeRange(START + 22 * 3600, 3600)} · Calls: 18 of 20 succeeded`
    )
    expect(marks[23].getAttribute('data-slot-status')).toBe('down')
  })

  it('labels the bar for screen readers', () => {
    render(<ModelHealthBar entry={entry({ checks: series({ 3: 1 }) })} />)
    expect(
      screen.getByRole('img', {
        name: 'Last 24 hours, one bar per hour: customer calls, or scheduled checks when nobody called',
      })
    ).toBeTruthy()
  })

  it('puts a "now" dot first, from recent calls', () => {
    const { container } = render(
      <ModelHealthBar
        entry={entry({
          calls: series({ 23: 30 }),
          call_ok: series({ 23: 30 }),
          now: { source: 'calls', total: 30, ok: 30, at: START + 23 * 3600 },
        })}
      />
    )
    const dot = screen.getByRole('img', {
      name: 'Now: 30 of 30 calls in the last 15 minutes succeeded',
    })
    expect(dot.getAttribute('data-now-status')).toBe('up')
    expect(container.querySelector('[data-now-status]')).toBe(dot)
    const bar = container.querySelector('[data-health-bar]')
    expect(bar).toBeTruthy()
    const order = bar ? dot.compareDocumentPosition(bar) : 0
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('falls back to the last check, then to "no recent data"', () => {
    const at = START + 23 * 3600 + 32 * 60
    const { unmount } = render(
      <ModelHealthBar
        entry={entry({
          checks: series({ 23: 1 }),
          now: { source: 'checks', total: 1, ok: 0, at },
        })}
      />
    )
    const failed = screen.getByRole('img', {
      name: `Now: no recent calls; the check at ${clockTime(at)} failed`,
    })
    expect(failed.getAttribute('data-now-status')).toBe('down')
    unmount()

    render(<ModelHealthBar entry={entry({ checks: series({ 2: 1 }) })} />)
    expect(
      screen
        .getByRole('img', { name: 'Now: no recent calls or checks' })
        .getAttribute('data-now-status')
    ).toBe('none')
  })
})

describe('ModelPerfLine with status data', () => {
  it('keeps the success rate of customer calls next to the bar', () => {
    const { container } = render(
      <ModelPerfLine
        perf={{
          success_rate: 94.1,
          avg_latency_ms: 1200,
          avg_tps: 50,
        }}
        health={entry({
          calls: series({ 23: 10 }),
          call_ok: series({ 23: 9 }),
        })}
      />
    )
    expect(container.querySelector('[data-health-bar]')).toBeTruthy()
    expect(container.textContent).toContain('Success rate 94.1%')
  })

  it('shows the share of passed checks when nobody called', () => {
    const { container } = render(
      <ModelPerfLine
        perf={undefined}
        health={entry({ checks: series({ 20: 4 }), passed: series({ 20: 3 }) })}
      />
    )
    expect(container.textContent?.trim()).toBe('Checks passed 75%')
  })

  it('draws an all-grey bar and no text when there are neither calls nor checks', () => {
    const { container } = render(
      <ModelPerfLine perf={undefined} health={entry({})} />
    )
    const marks = slots(container)
    expect(marks).toHaveLength(24)
    expect(
      marks.every((mark) => mark.getAttribute('data-slot-status') === 'none')
    ).toBe(true)
    expect(
      container
        .querySelector('[data-now-status]')
        ?.getAttribute('data-now-status')
    ).toBe('none')
    expect(container.textContent?.trim()).toBe('')
  })

  it('falls back to text before status data has loaded', () => {
    const { container } = render(<ModelPerfLine perf={undefined} />)
    expect(container.querySelector('[data-health-bar]')).toBeNull()
    expect(container.textContent).toContain('No performance data yet')
  })
})
