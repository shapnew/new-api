import { api } from '@/lib/api'

// P1-11: Type definitions matching backend JSON tags exactly
export interface CommissionRule {
  id: number
  rule_name: string
  rule_code: string
  rule_type: string
  level1_rate: number
  level2_rate: number
  level3_rate: number
  fixed_amount: number
  min_consumption: number
  max_commission: number
  daily_limit: number
  monthly_limit: number
  applicable_models: string
  excluded_models: string
  is_active: boolean
  priority: number
  created_at: number
  updated_at: number
}

export interface CommissionRuleCreateRequest {
  rule_name: string
  rule_code: string
  rule_type: string
  level1_rate: number
  level2_rate?: number
  level3_rate?: number
  fixed_amount?: number
  min_consumption?: number
  max_commission?: number
  daily_limit?: number
  monthly_limit?: number
  applicable_models?: string
  excluded_models?: string
  is_active?: boolean
  priority?: number
}

export interface CommissionRuleUpdateRequest {
  rule_name?: string
  rule_code?: string
  rule_type?: string
  level1_rate?: number
  level2_rate?: number
  level3_rate?: number
  fixed_amount?: number
  min_consumption?: number
  max_commission?: number
  daily_limit?: number
  monthly_limit?: number
  applicable_models?: string
  excluded_models?: string
  is_active?: boolean
  priority?: number
}

// CommissionRuleForm is the form type used in the UI
export type CommissionRuleForm = Required<CommissionRuleCreateRequest>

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
