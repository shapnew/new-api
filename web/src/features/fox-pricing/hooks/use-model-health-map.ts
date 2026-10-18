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
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { api } from '@/lib/api'

import {
  createHealthLookup,
  type HealthEntry,
  type ModelHealthSummary,
} from '../lib/model-health'

export type ModelHealthEntry = HealthEntry

export const HEALTH_REFRESH_MS = 60 * 1000

/**
 * Status bars per model name, refreshed every minute. Once loaded, every model
 * has an entry (all grey when the summary does not mention it).
 */
export function useModelHealthMap() {
  const query = useQuery({
    queryKey: ['model-health-summary'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean
        data?: ModelHealthSummary
      }>('/api/model-health/summary', { skipErrorHandler: true })
      return res.data?.success ? (res.data.data ?? null) : null
    },
    staleTime: 30 * 1000,
    refetchInterval: HEALTH_REFRESH_MS,
    retry: false,
  })

  return useMemo(() => createHealthLookup(query.data), [query.data])
}
