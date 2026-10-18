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
import { getRouteApi } from '@tanstack/react-router'

import { getLogStats, getUserLogStats } from '@/features/usage-logs/api'
import { useLogsViewScope } from '@/features/usage-logs/components/usage-logs-provider'
import { DEFAULT_LOG_STATS } from '@/features/usage-logs/constants'
import { buildApiParams } from '@/features/usage-logs/lib/utils'
import { requireServerSuccess } from '@/lib/server-error-message'

const route = getRouteApi('/_authenticated/usage-logs/$section')

/**
 * Usage, RPM and TPM of the current filters. Same query key and request as
 * the upstream stats badges, so both share one cached result.
 */
export function useLogStats() {
  const { isAdminView: isAdmin } = useLogsViewScope()
  const searchParams = route.useSearch()
  return useQuery({
    queryKey: ['usage-logs-stats', isAdmin, searchParams],
    queryFn: async () => {
      const params = buildApiParams({
        page: 1,
        pageSize: 1,
        searchParams,
        columnFilters: [],
        isAdmin,
      })
      const result = isAdmin
        ? requireServerSuccess(await getLogStats(params))
        : requireServerSuccess(await getUserLogStats(params))
      return result.success
        ? result.data || DEFAULT_LOG_STATS
        : DEFAULT_LOG_STATS
    },
    placeholderData: (previousData) => previousData,
  })
}
