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
export const DEFAULT_REFUND_CLAIM_DAILY_LIMIT = 3
export const DEFAULT_REFUND_CLAIM_LOOKBACK_DAYS = 3
export const MAX_REFUND_CLAIM_TAB_TITLE_LENGTH = 64

export interface RefundClaimConfig {
  enabled: boolean
  tabTitle: string
}

export const DEFAULT_REFUND_CLAIM_CONFIG: RefundClaimConfig = {
  enabled: false,
  tabTitle: '',
}

export interface RefundClaimStatusLike {
  refund_claim_enabled?: unknown
  refund_claim_tab_title?: unknown
}

export function resolveRefundClaimConfig(
  status: RefundClaimStatusLike | null | undefined,
  stored?: RefundClaimConfig
): RefundClaimConfig {
  const fallback = stored ?? DEFAULT_REFUND_CLAIM_CONFIG
  if (typeof status?.refund_claim_enabled !== 'boolean') {
    return fallback
  }
  return {
    enabled: status.refund_claim_enabled,
    tabTitle:
      typeof status.refund_claim_tab_title === 'string'
        ? status.refund_claim_tab_title.trim()
        : fallback.tabTitle,
  }
}
