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

import type { TopupInfo } from '@/features/wallet/types'

import { hasQuickTopup, pickQuickPresets } from '../quick-topup'

describe('quick top-up', () => {
  it('keeps the first three presets in site order and skips bad or repeated values', () => {
    expect(
      pickQuickPresets([
        { value: 10 },
        { value: 10 },
        { value: 0 },
        { value: 20, discount: 0.9 },
        { value: Number.NaN },
        { value: 50 },
        { value: 100 },
      ])
    ).toEqual([{ value: 10 }, { value: 20, discount: 0.9 }, { value: 50 }])
    expect(pickQuickPresets([])).toEqual([])
  })

  it('offers quick top-up exactly when the wallet shows payment buttons', () => {
    const base = {
      enable_online_topup: true,
      pay_methods: [{ name: 'Alipay', type: 'alipay' }],
    }
    expect(hasQuickTopup(base as unknown as TopupInfo)).toBe(true)
    expect(
      hasQuickTopup({ ...base, pay_methods: [] } as unknown as TopupInfo)
    ).toBe(false)
    expect(
      hasQuickTopup({
        ...base,
        enable_online_topup: false,
      } as unknown as TopupInfo)
    ).toBe(false)
    expect(
      hasQuickTopup({
        enable_online_topup: false,
        enable_stripe_topup: true,
        pay_methods: [{ name: 'Stripe', type: 'stripe' }],
      } as unknown as TopupInfo)
    ).toBe(true)
    expect(hasQuickTopup(null)).toBe(false)
  })
})
