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
import { afterEach, describe, expect, test } from 'vitest'

import { getBillingCurrencyLabel } from '@/lib/currency'
import {
  parseQuotaFromBillingAmount,
  quotaUnitsToBillingAmount,
} from '@/lib/format'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

afterEach(() => {
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG },
  })
})

describe('billing quota conversion', () => {
  test('uses USD money when general quota display is tokens', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'TOKENS',
        quotaPerUnit: 500_000,
      },
    })

    expect(getBillingCurrencyLabel()).toBe('USD')
    expect(quotaUnitsToBillingAmount(1_250_000)).toBe(2.5)
    expect(parseQuotaFromBillingAmount(2.5)).toBe(1_250_000)
  })

  test('uses the configured CNY exchange rate in both directions', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CNY',
        quotaPerUnit: 500_000,
        usdExchangeRate: 7.3,
      },
    })

    expect(getBillingCurrencyLabel()).toBe('CNY')
    expect(quotaUnitsToBillingAmount(1_000_000)).toBe(14.6)
    expect(parseQuotaFromBillingAmount(14.6)).toBe(1_000_000)
  })
})
