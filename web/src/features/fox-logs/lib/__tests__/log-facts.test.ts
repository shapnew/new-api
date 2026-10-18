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

import { usageLogSchema } from '@/features/usage-logs/data/schema'

import {
  formatLogRatio,
  isUnchargedError,
  logCacheTokens,
  logGroupText,
  logTokensPerSecond,
} from '../log-facts'

const log = (
  fields: Record<string, unknown>,
  other?: Record<string, unknown>
) =>
  usageLogSchema.parse({
    id: 1,
    user_id: 1,
    created_at: 1_790_000_000,
    type: 2,
    content: '',
    other: other ? JSON.stringify(other) : '',
    ...fields,
  })

describe('log facts', () => {
  it('formats ratios without trailing zeros', () => {
    expect(formatLogRatio(1)).toBe('1')
    expect(formatLogRatio(0.8)).toBe('0.8')
    expect(formatLogRatio(1.23456)).toBe('1.2346')
  })

  it('names the billed group and its effective ratio', () => {
    expect(logGroupText(log({ group: 'vip' }, { effective_ratio: 0.8 }))).toBe(
      'vip ×0.8'
    )
    expect(logGroupText(log({}, { group: 'default', group_ratio: 1 }))).toBe(
      'default ×1'
    )
    expect(logGroupText(log({ group: 'default' }))).toBe('default')
    expect(logGroupText(log({}))).toBe('')
  })

  it('only reports a speed when both time and output are known', () => {
    expect(
      logTokensPerSecond(log({ use_time: 2, completion_tokens: 301 }))
    ).toBe(151)
    expect(
      logTokensPerSecond(log({ use_time: 0, completion_tokens: 10 }))
    ).toBe(null)
    expect(logTokensPerSecond(log({ use_time: 3 }))).toBe(null)
  })

  it('sums the split cache writes, falling back to the total', () => {
    expect(
      logCacheTokens(
        log(
          {},
          {
            cache_tokens: 50,
            cache_creation_tokens: 99,
            cache_creation_tokens_5m: 10,
            cache_creation_tokens_1h: 5,
          }
        )
      )
    ).toEqual({ read: 50, write: 15 })
    expect(logCacheTokens(log({}, { cache_creation_tokens: 99 }))).toEqual({
      read: 0,
      write: 99,
    })
  })

  it('treats only free errors as not charged', () => {
    expect(isUnchargedError(log({ type: 5, quota: 0 }))).toBe(true)
    expect(isUnchargedError(log({ type: 5, quota: 12 }))).toBe(false)
    expect(isUnchargedError(log({ type: 2, quota: 0 }))).toBe(false)
  })
})
