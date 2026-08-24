// ============================================================================
// Commission Type Definitions
// ============================================================================

export interface CommissionInfo {
  total_commission: number
  settled_commission: number
  pending_commission: number
  refunded_commission: number
  aff_code: string
  aff_count: number
  aff_quota: number
  aff_history_quota: number
  quota_per_unit: number
}

export interface CommissionLog {
  id: number
  username: string
  level: number
  model_name: string
  consumption_quota: number
  commission_rate: number
  commission_quota: number
  status: 'pending' | 'settled' | 'refunded'
  // P1-14: Backend returns RFC3339 string, frontend needs to parse it
  created_at: number | string
  settled_at?: number | string
}

export interface CommissionLogsResponse {
  items: CommissionLog[]
  total: number
}

export interface CommissionLevelStats {
  count: number
  total_commission: number
}

export interface CommissionStatsResponse {
  stats: {
    level1?: CommissionLevelStats
    level2?: CommissionLevelStats
    level3?: CommissionLevelStats
  }
}

export interface ConsumptionLog {
  id: number
  model_name: string
  consumption: number
  request_count: number
  created_at: number
}

export interface ConsumptionLogsResponse {
  items: ConsumptionLog[]
  total: number
}

export interface CommissionTransferRequest {
  amount: number
}

export interface CommissionLogsParams {
  page?: number
  limit?: number
  status?: string
}

export interface ConsumptionLogsParams {
  page?: number
  limit?: number
}

export type CommissionPeriod = 'daily' | 'weekly' | 'monthly' | 'all'
