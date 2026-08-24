import { describe, expect, it } from 'vitest'

import {
  resolveModelRatioOverride,
  resolveUserPricingRatio,
} from '../model-helpers'

describe('resolveModelRatioOverride', () => {
  it('uses exact model rules before family rules', () => {
    const config = { models: { 'gpt-*': 0.9, 'gpt-4o': 0.8 } }

    expect(resolveModelRatioOverride(config, 'gpt-4o')).toBe(0.8)
  })

  it('uses the longest matching model prefix', () => {
    const config = { models: { 'gpt-*': 0.9, 'gpt-4o-*': 0.85 } }

    expect(resolveModelRatioOverride(config, 'gpt-4o-mini')).toBe(0.85)
  })

  it('falls back to the configured default and then standard pricing', () => {
    expect(resolveModelRatioOverride({ default: 0.95 }, 'claude-sonnet')).toBe(
      0.95
    )
    expect(resolveModelRatioOverride(null, 'claude-sonnet')).toBe(1)
  })

  it('does not stack a discount tier with a better group promotion', () => {
    expect(
      resolveUserPricingRatio(0.5, null, { models: { 'gpt-*': 0.9 } }, 'gpt-4o')
    ).toEqual({ ratio: 0.5, source: 'group' })
  })

  it('uses the tier when it gives the user a better price', () => {
    expect(
      resolveUserPricingRatio(0.5, null, { models: { 'gpt-*': 0.4 } }, 'gpt-4o')
    ).toEqual({ ratio: 0.4, source: 'tier' })
  })

  it('uses min of all candidates, not multiplication', () => {
    // G=0.5, D=0.9, T=0.4 → E=0.4 (min wins, not 0.5*0.9=0.45)
    expect(
      resolveUserPricingRatio(
        0.5,
        { models: { 'gpt-*': 0.9 } },
        { models: { 'gpt-*': 0.4 } },
        'gpt-4o'
      )
    ).toEqual({ ratio: 0.4, source: 'tier' })
  })

  it('direct lower than tier wins', () => {
    // G=1.0, D=0.3, T=0.5 → E=0.3 (direct is lower)
    expect(
      resolveUserPricingRatio(
        1.0,
        { models: { 'gpt-*': 0.3 } },
        { models: { 'gpt-*': 0.5 } },
        'gpt-4o'
      )
    ).toEqual({ ratio: 0.3, source: 'direct' })
  })

  it('promotion group lower than both direct and tier', () => {
    // G=0.5, D=0.8, T=0.9 → E=0.5 (group is lowest)
    expect(
      resolveUserPricingRatio(
        0.5,
        { models: { 'gpt-*': 0.8 } },
        { models: { 'gpt-*': 0.9 } },
        'gpt-4o'
      )
    ).toEqual({ ratio: 0.5, source: 'group' })
  })

  it('free group stays free regardless of personal discount', () => {
    // G=0, T=0.4 → E=0 (free group always stays free)
    expect(
      resolveUserPricingRatio(0, null, { models: { 'gpt-*': 0.4 } }, 'gpt-4o')
    ).toEqual({ ratio: 0, source: 'group' })
  })

  it('keeps the discount tier active when no custom default is configured', () => {
    expect(
      resolveUserPricingRatio(1, { models: {} }, { default: 0.9 }, 'gpt-4o')
    ).toEqual({ ratio: 0.9, source: 'tier' })
  })
})
