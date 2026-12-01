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
import { describe, expect, test } from 'vitest'

import type { TopupInfo } from '../../types'
import {
  resolveTopupHandoff,
  walletOffersPaymentMethods,
} from '../topup-handoff'

const topupInfo = {
  enable_online_topup: true,
  enable_stripe_topup: false,
  min_topup: 10,
  stripe_min_topup: 0,
  amount_options: [10, 20, 50],
  discount: {},
  pay_methods: [
    { name: 'Alipay', type: 'alipay' },
    { name: 'WeChat', type: 'wxpay', min_topup: 50 },
  ],
} as unknown as TopupInfo

const presets = [{ value: 10 }, { value: 20 }, { value: 50 }]

describe('resolveTopupHandoff', () => {
  test('selects the preset and the method when both are valid', () => {
    expect(
      resolveTopupHandoff(topupInfo, presets, { amount: 20, method: 'alipay' })
    ).toEqual({
      amount: 20,
      preset: 20,
      method: { name: 'Alipay', type: 'alipay' },
    })
  })

  test('keeps the amount but drops a method whose minimum is not met', () => {
    expect(
      resolveTopupHandoff(topupInfo, presets, { amount: 20, method: 'wxpay' })
    ).toEqual({ amount: 20, preset: 20, method: null })
  })

  test('ignores unknown methods and marks custom amounts as non-preset', () => {
    expect(
      resolveTopupHandoff(topupInfo, presets, { amount: 35, method: 'paypal' })
    ).toEqual({ amount: 35, preset: null, method: null })
  })

  test('falls back to the normal wallet for amounts below the minimum or junk', () => {
    expect(resolveTopupHandoff(topupInfo, presets, { amount: 5 })).toBeNull()
    expect(
      resolveTopupHandoff(topupInfo, presets, { amount: Number.NaN })
    ).toBeNull()
    expect(resolveTopupHandoff(topupInfo, presets, { amount: -20 })).toBeNull()
    expect(resolveTopupHandoff(topupInfo, presets, undefined)).toBeNull()
    expect(resolveTopupHandoff(null, presets, { amount: 20 })).toBeNull()
  })

  test('starts the wallet as usual when it would show no payment buttons', () => {
    const off = { ...topupInfo, enable_online_topup: false } as TopupInfo
    expect(
      resolveTopupHandoff(off, presets, { amount: 20, method: 'alipay' })
    ).toBeNull()
  })

  test('accepts a Stripe-only site, because the wallet lists Stripe too', () => {
    const stripeOnly = {
      ...topupInfo,
      enable_online_topup: false,
      enable_stripe_topup: true,
      stripe_min_topup: 5,
      pay_methods: [{ name: 'Stripe', type: 'stripe', min_topup: 5 }],
    } as unknown as TopupInfo
    expect(
      resolveTopupHandoff(stripeOnly, presets, { amount: 20, method: 'stripe' })
    ).toEqual({
      amount: 20,
      preset: 20,
      method: { name: 'Stripe', type: 'stripe', min_topup: 5 },
    })
  })

  test('accepts a HaozPay-only site when enable_haozpay_topup is enabled', () => {
    const haozPayOnly = {
      ...topupInfo,
      enable_online_topup: false,
      enable_haozpay_topup: true,
      pay_methods: [{ name: '皓臻支付', type: 'haozpay', min_topup: 10 }],
    } as unknown as TopupInfo
    expect(
      resolveTopupHandoff(haozPayOnly, presets, {
        amount: 20,
        method: 'haozpay',
      })
    ).toEqual({
      amount: 20,
      preset: 20,
      method: { name: '皓臻支付', type: 'haozpay', min_topup: 10 },
    })
  })

  test('floors fractional amounts the same way payment requests do', () => {
    expect(
      resolveTopupHandoff(topupInfo, presets, { amount: 50.9, method: 'wxpay' })
    ).toEqual({
      amount: 50,
      preset: 50,
      method: { name: 'WeChat', type: 'wxpay', min_topup: 50 },
    })
  })
})

describe('walletOffersPaymentMethods', () => {
  test('matches the wallet: a top-up channel is on and methods are listed', () => {
    expect(walletOffersPaymentMethods(topupInfo)).toBe(true)
    expect(
      walletOffersPaymentMethods({
        ...topupInfo,
        enable_online_topup: false,
      } as TopupInfo)
    ).toBe(false)
    expect(
      walletOffersPaymentMethods({
        ...topupInfo,
        enable_online_topup: false,
        enable_waffo_topup: true,
      } as TopupInfo)
    ).toBe(true)
    expect(
      walletOffersPaymentMethods({
        ...topupInfo,
        pay_methods: [],
      } as unknown as TopupInfo)
    ).toBe(false)
    expect(walletOffersPaymentMethods(null)).toBe(false)
  })
})
