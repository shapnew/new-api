import { api } from '@/lib/api'

export interface CommissionRule {
  id: number
  name: string
  level1_rate: number
  level2_rate: number
  level3_rate: number
  min_consumption: number
  max_commission: number
  is_active: boolean
  created_at: number
  updated_at: number
}

export interface CommissionRuleCreateRequest {
  name: string
  level1_rate: number
  level2_rate?: number
  level3_rate?: number
  min_consumption?: number
  max_commission?: number
}

export interface CommissionRuleUpdateRequest {
  name?: string
  level1_rate?: number
  level2_rate?: number
  level3_rate?: number
  min_consumption?: number
  max_commission?: number
}

// Alias for backward compatibility with system-settings commission
export type CommissionRuleForm = CommissionRuleCreateRequest

export async function getCommissionRules(): Promise<{
  success?: boolean
  message?: string
  data?: CommissionRule[]
}> {
  const res = await api.get('/api/admin/commission/rules')
  return res.data
}

// Alias for backward compatibility with system-settings commission
export const listCommissionRules = getCommissionRules

export async function createCommissionRule(
  request: CommissionRuleCreateRequest
): Promise<{ success?: boolean; message?: string; data?: CommissionRule }> {
  const res = await api.post('/api/admin/commission/rules', request)
  return res.data
}

export async function updateCommissionRule(
  id: number,
  request: CommissionRuleUpdateRequest
): Promise<{ success?: boolean; message?: string }> {
  const res = await api.put(`/api/admin/commission/rules/${id}`, request)
  return res.data
}

export async function deleteCommissionRule(
  id: number
): Promise<{ success?: boolean; message?: string }> {
  const res = await api.delete(`/api/admin/commission/rules/${id}`)
  return res.data
}

export async function toggleCommissionRule(
  id: number,
  isActive: boolean
): Promise<{ success?: boolean; message?: string }> {
  const res = await api.patch(`/api/admin/commission/rules/${id}/toggle`, {
    is_active: isActive,
  })
  return res.data
}
