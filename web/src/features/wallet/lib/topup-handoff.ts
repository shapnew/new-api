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
import type { PaymentMethod, PresetAmount, TopupInfo } from '../types'
import { getMinTopupAmount } from './payment'

/** Amount and payment method picked on the console overview. */
export interface TopupHandoffRequest {
  amount: number
  method?: string
}

export interface TopupHandoff {
  amount: number
  /** The matching preset, so the wallet highlights it. */
  preset: number | null
  /** Set only when the method exists and accepts this amount. */
  method: PaymentMethod | null
}

/**
 * Whether the wallet shows its standard payment buttons: the same rule as
 * the recharge card (components/recharge-form-card.tsx), which lists
 * `pay_methods` only while epay, Stripe or Waffo top-up is switched on.
 */
export function walletOffersPaymentMethods(
  topupInfo: TopupInfo | null
): boolean {
  if (!topupInfo) return false
  const topupOn =
    topupInfo.enable_online_topup ||
    topupInfo.enable_stripe_topup ||
    topupInfo.enable_waffo_topup ||
    topupInfo.enable_waffo_pancake_topup ||
    topupInfo.enable_haozpay_topup
  return (
    Boolean(topupOn) &&
    Array.isArray(topupInfo.pay_methods) &&
    topupInfo.pay_methods.length > 0
  )
}

/**
 * Validate a top-up handed over from the console overview against the
 * site's own top-up settings. Returns null when the wallet should start
 * as usual (including when the wallet would show no payment buttons).
 * When a method is returned the wallet opens its normal confirmation
 * dialog; nothing is paid without the user confirming there.
 */
export function resolveTopupHandoff(
  topupInfo: TopupInfo | null,
  presets: PresetAmount[],
  request: TopupHandoffRequest | undefined
): TopupHandoff | null {
  if (!topupInfo || !request || !walletOffersPaymentMethods(topupInfo)) {
    return null
  }
  const amount = Math.floor(request.amount)
  if (!Number.isFinite(amount) || amount <= 0) return null

  const minTopup = getMinTopupAmount(topupInfo)
  if (amount < minTopup) return null

  const preset = presets.some((item) => item.value === amount) ? amount : null
  const candidate =
    topupInfo.pay_methods?.find((item) => item.type === request.method) ?? null
  const method =
    candidate && amount >= Math.max(candidate.min_topup || 0, minTopup)
      ? candidate
      : null

  return { amount, preset, method }
}
