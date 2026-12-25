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
export type RefundAnomalyType = 'empty_reply' | 'safety_blocked' | 'truncated'

export interface RefundClaimEligibleItem {
  log_id: number
  request_id: string
  model_name: string
  quota: number
  prompt_tokens: number
  completion_tokens: number
  is_stream: boolean
  created_at: number
  anomaly_type: RefundAnomalyType
  anomaly_types: RefundAnomalyType[]
  anomaly_detail: string
  reasoning_only: boolean
  claimed: boolean
  claimed_at?: number
}

export interface RefundClaimEligibleResponse {
  daily_limit: number
  default_daily_limit?: number
  user_group?: string
  group_daily_limit_matched?: boolean
  used_today: number
  remaining_today: number
  lookback_days: number
  enabled_types: {
    empty_reply: boolean
    safety_blocked: boolean
    truncated: boolean
  }
  items: RefundClaimEligibleItem[]
}

export interface RefundClaimRecord {
  id: number
  user_id: number
  username: string
  claim_date: string
  request_id: string
  log_id: number
  model_name: string
  anomaly_type: RefundAnomalyType
  anomaly_detail: string
  quota_refunded: number
  log_created_at: number
  created_at: number
}

export interface RefundClaimHistoryResponse {
  items: RefundClaimRecord[]
  total: number
  page: number
  page_size: number
}

export interface SubmitRefundClaimResponse {
  claim: RefundClaimRecord
  daily_limit: number
  default_daily_limit?: number
  user_group?: string
  group_daily_limit_matched?: boolean
  used_today: number
  remaining_today: number
}
