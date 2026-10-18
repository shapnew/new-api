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

import { onboardingProgress, shouldShowOnboarding } from '../onboarding'

const account = { quota: 0, usedQuota: 0, requestCount: 0, keyCount: 0 }

describe('onboardingProgress', () => {
  it('starts a brand-new account on step one', () => {
    expect(onboardingProgress(account)).toEqual({
      funded: false,
      hasKey: false,
      called: false,
      done: 0,
      complete: false,
      current: 0,
    })
  })

  it('counts an account that already spent its balance as funded', () => {
    expect(onboardingProgress({ ...account, usedQuota: 500 }).funded).toBe(true)
  })

  it('points at the first unfinished step', () => {
    const progress = onboardingProgress({
      ...account,
      quota: 1000,
      keyCount: 1,
    })
    expect(progress.done).toBe(2)
    expect(progress.current).toBe(2)
  })

  it('completes once all three steps are done', () => {
    const progress = onboardingProgress({
      quota: 1,
      usedQuota: 1,
      requestCount: 3,
      keyCount: 2,
    })
    expect(progress.complete).toBe(true)
    expect(progress.current).toBeNull()
  })
})

describe('shouldShowOnboarding', () => {
  it('shows the guide only to people who have never called and did not skip it', () => {
    const fresh = onboardingProgress(account)
    expect(shouldShowOnboarding(fresh, false)).toBe(true)
    expect(shouldShowOnboarding(fresh, true)).toBe(false)
  })

  it('hides the guide for anyone who has already made a call', () => {
    const veteran = onboardingProgress({ ...account, requestCount: 12 })
    expect(veteran.hasKey).toBe(false)
    expect(shouldShowOnboarding(veteran, false)).toBe(false)
  })
})
