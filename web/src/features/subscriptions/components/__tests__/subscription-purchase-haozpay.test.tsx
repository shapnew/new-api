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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import type { PlanRecord } from '../../types'
import { SubscriptionPurchaseDialog } from '../dialogs/subscription-purchase-dialog'

const samplePlan: PlanRecord = {
  plan: {
    id: 7,
    title: 'Pro Plan',
    subtitle: '',
    price_amount: 29.9,
    currency: 'CNY',
    duration_unit: 'month',
    duration_value: 1,
    quota_reset_period: 'never',
    enabled: true,
    sort_order: 0,
    allow_balance_pay: true,
    allow_wallet_overflow: true,
    max_purchase_per_user: 0,
    total_amount: 5000000,
  },
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SubscriptionPurchaseDialog HaozPay support', () => {
  it('initiates HaozPay cashier checkout and opens the returned pay_link', async () => {
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        message: 'success',
        data: {
          pay_link: 'https://cashier.haozpay.com/pay/SUB_007',
          trade_no: 'HZ_SUB_007',
        },
      },
    })
    const openSpy = vi
      .spyOn(window, 'open')
      .mockImplementation(() => ({}) as Window)
    const onOpenChange = vi.fn()
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })

    render(
      <QueryClientProvider client={client}>
        <SubscriptionPurchaseDialog
          open
          onOpenChange={onOpenChange}
          plan={samplePlan}
          enableHaozPay
        />
      </QueryClientProvider>
    )

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'HaozPay' }))

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/api/subscription/haozpay/pay', {
        plan_id: 7,
      })
    )
    expect(openSpy).toHaveBeenCalledWith(
      'https://cashier.haozpay.com/pay/SUB_007',
      '_blank'
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
