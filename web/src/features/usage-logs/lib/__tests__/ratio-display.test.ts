import { describe, expect, test } from 'vitest'

import {
  getEffectiveLogRatio,
  getLogDiscountPercent,
} from '../format'

describe('usage log ratio display', () => {
  test('uses the persisted effective ratio and converts it to a discount', () => {
    const other = { effective_ratio: 0.5, group_ratio: 1, user_group_ratio: 0.9 }

    expect(getEffectiveLogRatio(other)).toBe(0.5)
    expect(getLogDiscountPercent(other)).toBe(50)
  })

  test('reconstructs the lowest ratio for legacy logs without a persisted ratio', () => {
    const other = { group_ratio: 0.8, user_group_ratio: 0.6 }

    expect(getEffectiveLogRatio(other)).toBe(0.6)
    expect(getLogDiscountPercent(other)).toBe(40)
  })

  test('does not label a surcharge as a discount', () => {
    expect(getLogDiscountPercent({ effective_ratio: 1.2 })).toBeNull()
  })
})
