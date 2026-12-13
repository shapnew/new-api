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
import type { ApiResponse } from '@/features/auth/types'
import { api } from '@/lib/api'

import type {
  RefundClaimEligibleResponse,
  RefundClaimHistoryResponse,
  SubmitRefundClaimResponse,
} from './types'

export async function getEligibleRefundClaims(params?: {
  anomaly_type?: string
  request_id?: string
}): Promise<ApiResponse<RefundClaimEligibleResponse>> {
  const search = new URLSearchParams()
  if (params?.anomaly_type) search.set('anomaly_type', params.anomaly_type)
  if (params?.request_id) search.set('request_id', params.request_id)
  const query = search.toString()
  const res = await api.get<ApiResponse<RefundClaimEligibleResponse>>(
    `/api/user/refund-claims/eligible${query ? `?${query}` : ''}`
  )
  return res.data
}

export async function submitRefundClaim(
  requestId: string
): Promise<ApiResponse<SubmitRefundClaimResponse>> {
  const res = await api.post<ApiResponse<SubmitRefundClaimResponse>>(
    '/api/user/refund-claims',
    { request_id: requestId }
  )
  return res.data
}

export async function getUserRefundClaimsHistory(
  page = 1,
  pageSize = 20
): Promise<ApiResponse<RefundClaimHistoryResponse>> {
  const search = new URLSearchParams({
    p: String(page),
    page_size: String(pageSize),
  })
  const res = await api.get<ApiResponse<RefundClaimHistoryResponse>>(
    `/api/user/refund-claims/history?${search.toString()}`
  )
  return res.data
}

export async function getAllRefundClaims(params?: {
  keyword?: string
  anomaly_type?: string
  page?: number
  pageSize?: number
}): Promise<ApiResponse<RefundClaimHistoryResponse>> {
  const search = new URLSearchParams({
    p: String(params?.page ?? 1),
    page_size: String(params?.pageSize ?? 20),
  })
  if (params?.keyword) search.set('keyword', params.keyword)
  if (params?.anomaly_type) search.set('anomaly_type', params.anomaly_type)
  const res = await api.get<ApiResponse<RefundClaimHistoryResponse>>(
    `/api/user/refund-claims?${search.toString()}`
  )
  return res.data
}
