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
import { useEffect } from 'react'

import { getUserQuotaDates } from '@/features/dashboard/api'
import { getApiKeys } from '@/features/keys/api'
import type { ApiKey } from '@/features/keys/types'
import { getUserLogStats } from '@/features/usage-logs/api'
import { getSelf, getUserModels } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'

import { rangeWindow, type BillRange, type QuotaBucket } from '../lib/receipt'

/**
 * Every query of the overview reads an existing endpoint through the
 * project's own API helpers — no new backend calls, no new business rules.
 * Secondary widgets swallow their errors so a hiccup in one card never takes
 * the whole console to the error page.
 */
const LIVE_INTERVAL = 15_000
const SLOW_INTERVAL = 60_000

export interface AccountSnapshot {
  quota: number
  usedQuota: number
  requestCount: number
  displayName: string
  group: string
}

function toSnapshot(
  user: Partial<AuthUser> | null | undefined
): AccountSnapshot {
  return {
    quota: Number(user?.quota ?? 0),
    usedQuota: Number(user?.used_quota ?? 0),
    requestCount: Number(user?.request_count ?? 0),
    displayName: user?.display_name || user?.username || '',
    group: (user?.group || 'default').trim() || 'default',
  }
}

/** Fresh balance/usage for the current user, mirrored into the auth store. */
export function useAccountSnapshot(pollMs: number | false) {
  const storeUser = useAuthStore((state) => state.auth.user)
  const query = useQuery({
    queryKey: ['fox-overview', 'self'],
    queryFn: async () => {
      const response = requireServerSuccess(await getSelf())
      return (response.data ?? null) as Partial<AuthUser> | null
    },
    refetchInterval: pollMs,
    refetchIntervalInBackground: false,
  })

  const fresh = query.data
  useEffect(() => {
    if (!fresh) return
    const auth = useAuthStore.getState().auth
    const current = auth.user
    if (!current || current.id !== fresh.id) return
    if (
      current.quota === fresh.quota &&
      current.used_quota === fresh.used_quota &&
      current.request_count === fresh.request_count &&
      current.group === (fresh.group ?? current.group)
    ) {
      return
    }
    auth.setUser({
      ...current,
      quota: fresh.quota,
      used_quota: fresh.used_quota,
      request_count: fresh.request_count,
      group: fresh.group ?? current.group,
    })
  }, [fresh])

  return {
    snapshot: toSnapshot(fresh ?? storeUser),
    isFetched: query.isFetched,
    refetch: query.refetch,
  }
}

/** The user's keys, enabled ones first (the API pages by newest). */
export function useOverviewKeys(refreshTrigger: number) {
  return useQuery({
    queryKey: ['fox-overview', 'keys', refreshTrigger],
    queryFn: async (): Promise<ApiKey[]> => {
      const response = requireServerSuccess(
        await getApiKeys({ p: 1, size: 20 })
      )
      const items = response.data?.items ?? []
      return [...items].sort(
        (a, b) => Number(a.status !== 1) - Number(b.status !== 1)
      )
    },
    staleTime: 30_000,
  })
}

export function useExampleModels() {
  return useQuery({
    queryKey: ['fox-overview', 'user-models'],
    queryFn: async () => {
      try {
        const response = await getUserModels()
        return response.success ? (response.data ?? []) : []
      } catch {
        return []
      }
    },
    staleTime: 5 * 60_000,
  })
}

export interface BillData {
  ok: boolean
  buckets: QuotaBucket[]
}

/** Per-model hourly buckets for the receipt (always the user's own data). */
export function useBillBuckets(range: BillRange, live: boolean) {
  return useQuery({
    queryKey: ['fox-overview', 'bill', range],
    queryFn: async (): Promise<BillData> => {
      try {
        const response = await getUserQuotaDates(
          { ...rangeWindow(range), default_time: 'hour' },
          false
        )
        return {
          ok: response.success,
          buckets: response.success ? response.data : [],
        }
      } catch {
        return { ok: false, buckets: [] }
      }
    },
    refetchInterval: live ? SLOW_INTERVAL : false,
    refetchIntervalInBackground: false,
  })
}

/** Real-time spend total from the logs (the buckets lag by a few minutes). */
export function useLiveSpend(range: BillRange, live: boolean) {
  return useQuery({
    queryKey: ['fox-overview', 'live-spend', range],
    queryFn: async (): Promise<number | null> => {
      try {
        const response = await getUserLogStats({
          type: 2,
          ...rangeWindow(range),
        })
        return response.success ? Number(response.data?.quota ?? 0) : null
      } catch {
        return null
      }
    },
    refetchInterval: live ? LIVE_INTERVAL : false,
    refetchIntervalInBackground: false,
  })
}

export const OVERVIEW_LIVE_INTERVAL = LIVE_INTERVAL
