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
import { describe, expect, it } from 'vitest'

import {
  aggregateByModel,
  dailySpend,
  foldLines,
  pendingQuota,
  rangeDateLabel,
  rangeWindow,
  runwayDays,
  totalsOf,
  type ReceiptLine,
} from '../receipt'

const seconds = (date: Date) => Math.floor(date.getTime() / 1000)

describe('rangeWindow', () => {
  const now = new Date(2026, 9, 8, 15, 30, 12)

  it('starts today at local midnight', () => {
    expect(rangeWindow('today', now)).toEqual({
      start_timestamp: seconds(new Date(2026, 9, 8)),
      end_timestamp: seconds(now),
    })
  })

  it('covers seven and thirty calendar days including today', () => {
    expect(rangeWindow('week', now).start_timestamp).toBe(
      seconds(new Date(2026, 9, 2))
    )
    expect(rangeWindow('month', now).start_timestamp).toBe(
      seconds(new Date(2026, 8, 9))
    )
  })
})

describe('aggregateByModel', () => {
  it('sums hourly buckets per model and sorts by spend', () => {
    const lines = aggregateByModel([
      { model_name: 'gpt-4o-mini', count: 3, token_used: 300, quota: 600 },
      {
        model_name: 'claude-sonnet-4-5',
        count: 1,
        token_used: 900,
        quota: 4000,
      },
      { model_name: ' gpt-4o-mini ', count: 2, token_used: 200, quota: 400 },
    ])
    expect(lines).toEqual([
      { model: 'claude-sonnet-4-5', count: 1, tokens: 900, quota: 4000 },
      { model: 'gpt-4o-mini', count: 5, tokens: 500, quota: 1000 },
    ])
  })

  it('labels unnamed buckets and drops empty ones', () => {
    const lines = aggregateByModel([
      { count: 1, quota: 10 },
      { model_name: 'idle', count: 0, quota: 0 },
    ])
    expect(lines).toEqual([{ model: '-', count: 1, tokens: 0, quota: 10 }])
  })

  it('breaks spend ties by call count, then by name', () => {
    const lines = aggregateByModel([
      { model_name: 'b', count: 1, quota: 5 },
      { model_name: 'a', count: 1, quota: 5 },
      { model_name: 'c', count: 4, quota: 5 },
    ])
    expect(lines.map((line) => line.model)).toEqual(['c', 'a', 'b'])
  })
})

describe('totalsOf', () => {
  it('adds up every line', () => {
    expect(
      totalsOf([
        { model: 'a', count: 1, tokens: 10, quota: 100 },
        { model: 'b', count: 2, tokens: 20, quota: 200 },
      ])
    ).toEqual({ count: 3, tokens: 30, quota: 300 })
  })
})

describe('foldLines', () => {
  const lines = (count: number): ReceiptLine[] =>
    Array.from({ length: count }, (_, index) => ({
      model: `model-${index}`,
      count: 1,
      tokens: 10,
      quota: 100 - index,
    }))

  it('never folds a single extra line', () => {
    const result = foldLines(lines(8))
    expect(result.shown).toHaveLength(8)
    expect(result.others).toBeNull()
  })

  it('folds two or more extra lines into one', () => {
    const result = foldLines(lines(10))
    expect(result.shown).toHaveLength(7)
    expect(result.others).toEqual({
      models: 3,
      count: 3,
      tokens: 30,
      quota: 93 + 92 + 91,
    })
  })
})

describe('pendingQuota', () => {
  it('shows only spend that the summary has not caught up with', () => {
    expect(pendingQuota(1500, 1000)).toBe(500)
    expect(pendingQuota(800, 1000)).toBe(0)
  })

  it('ignores a missing live total', () => {
    expect(pendingQuota(null, 1000)).toBe(0)
    expect(pendingQuota(undefined, 1000)).toBe(0)
    expect(pendingQuota(Number.NaN, 1000)).toBe(0)
  })
})

describe('runwayDays', () => {
  it('extrapolates from the average daily spend', () => {
    expect(runwayDays(1000, 700, 7)).toBe(10)
    expect(runwayDays(50, 700, 7)).toBe(0)
  })

  it('returns null when there is no spend to go on', () => {
    expect(runwayDays(1000, 0, 7)).toBeNull()
    expect(runwayDays(1000, 700, 0)).toBeNull()
  })
})

describe('dailySpend', () => {
  const now = new Date(2026, 9, 8, 15, 0, 0)
  const at = (day: number, hour: number) =>
    seconds(new Date(2026, 9, day, hour))

  it('puts each hourly bucket on its local calendar day, oldest first', () => {
    const days = dailySpend(
      [
        { created_at: at(8, 9), quota: 100 },
        { created_at: at(8, 14), quota: 50 },
        { created_at: at(6, 23), quota: 30 },
        { created_at: at(2, 0), quota: 7 },
        { created_at: at(1, 23), quota: 999 },
      ],
      7,
      now
    )
    expect(days).toHaveLength(7)
    expect(days[0].start).toBe(seconds(new Date(2026, 9, 2)))
    expect(days.map((day) => day.quota)).toEqual([7, 0, 0, 0, 30, 0, 150])
  })

  it('ignores buckets without a timestamp', () => {
    const days = dailySpend([{ quota: 5 }], 3, now)
    expect(days.every((day) => day.quota === 0)).toBe(true)
  })
})

describe('rangeDateLabel', () => {
  const now = new Date(2026, 9, 9, 15, 30)
  it('prints the day for today and the window for longer periods', () => {
    expect(rangeDateLabel('today', 'en-US', now)).toBe('October 9')
    expect(rangeDateLabel('week', 'en-US', now)).toBe('October 3 – October 9')
    expect(rangeDateLabel('month', 'en-US', now)).toBe(
      'September 10 – October 9'
    )
    expect(rangeDateLabel('today', 'zh-CN', now)).toBe('10月9日')
    expect(rangeDateLabel('week', 'zh-CN', now)).toBe('10月3日 – 10月9日')
  })
})
