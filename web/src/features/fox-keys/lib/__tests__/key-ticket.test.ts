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
  isStaleKey,
  keyExpiry,
  keyQuota,
  keySearchValue,
  keyStateAction,
  routeKeySearch,
} from '../key-ticket'

describe('routeKeySearch', () => {
  it('searches by key when the text starts with sk-', () => {
    expect(routeKeySearch('  sk-abc123 ')).toEqual({
      name: '',
      token: 'sk-abc123',
    })
    expect(routeKeySearch('SK-Upper')).toEqual({ name: '', token: 'SK-Upper' })
  })

  it('searches by name otherwise, keeping wildcards as typed', () => {
    expect(routeKeySearch('Cherry %')).toEqual({ name: 'Cherry %', token: '' })
    expect(routeKeySearch('   ')).toEqual({ name: '', token: '' })
  })

  it('shows the active filter in the box', () => {
    expect(keySearchValue('name', '')).toBe('name')
    expect(keySearchValue(undefined, 'sk-1')).toBe('sk-1')
    expect(keySearchValue(undefined, '')).toBe('')
  })
})

describe('keyStateAction', () => {
  const now = Date.UTC(2026, 9, 10)
  const base = {
    expired_time: -1,
    unlimited_quota: false,
    remain_quota: 100,
  }
  it('toggles plain enabled and disabled keys', () => {
    expect(keyStateAction({ ...base, status: 1 }, now)).toBe('disable')
    expect(keyStateAction({ ...base, status: 2 }, now)).toBe('enable')
  })

  it('offers renew or add quota while the key cannot work', () => {
    expect(
      keyStateAction({ ...base, status: 3, expired_time: now / 1000 - 60 }, now)
    ).toBe('renew')
    expect(
      keyStateAction({ ...base, status: 2, expired_time: now / 1000 - 60 }, now)
    ).toBe('renew')
    expect(keyStateAction({ ...base, status: 4, remain_quota: 0 }, now)).toBe(
      'top-up'
    )
  })

  it('goes back to enable once the editor fixed the date or quota', () => {
    expect(
      keyStateAction(
        { ...base, status: 3, expired_time: now / 1000 + 86400 },
        now
      )
    ).toBe('enable')
    expect(keyStateAction({ ...base, status: 4, remain_quota: 50 }, now)).toBe(
      'enable'
    )
    expect(
      keyStateAction(
        { ...base, status: 4, remain_quota: 0, unlimited_quota: true },
        now
      )
    ).toBe('enable')
  })
})

describe('keyQuota', () => {
  it('computes the remaining share of used + remaining', () => {
    expect(
      keyQuota({ unlimited_quota: false, used_quota: 25, remain_quota: 75 })
    ).toEqual({
      limited: true,
      remaining: 75,
      used: 25,
      total: 100,
      percent: 75,
    })
  })

  it('clamps and treats unlimited keys as no progress', () => {
    expect(
      keyQuota({ unlimited_quota: false, used_quota: 10, remain_quota: -5 })
        .percent
    ).toBe(0)
    expect(
      keyQuota({ unlimited_quota: true, used_quota: 10, remain_quota: 0 })
    ).toMatchObject({ limited: false, percent: 0 })
  })
})

describe('keyExpiry and isStaleKey', () => {
  const now = Date.UTC(2026, 9, 10)
  it('reads -1 as never and compares in milliseconds', () => {
    expect(keyExpiry(-1, now)).toBe('never')
    expect(keyExpiry(now / 1000 - 1, now)).toBe('expired')
    expect(keyExpiry(now / 1000 + 60, now)).toBe('active')
  })

  it('flags keys unused for about three months', () => {
    expect(isStaleKey(0, now)).toBe(false)
    expect(isStaleKey(now / 1000 - 100 * 86400, now)).toBe(true)
    expect(isStaleKey(now / 1000 - 10 * 86400, now)).toBe(false)
  })
})
