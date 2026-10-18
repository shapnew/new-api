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

import { useStatus } from '@/hooks/use-status'
import { getUserGroups } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

const EMPTY: Record<string, number | string> = {}

/**
 * The viewer's group and the ratio of every group they can use. Shares the
 * ['user-groups'] query with the keys table and the key drawer.
 */
export function useKeyGroupInfo() {
  const userGroup = useAuthStore((state) => state.auth.user?.group) || ''
  const { data } = useQuery({
    queryKey: ['user-groups'],
    queryFn: async () => requireServerSuccess(await getUserGroups()),
    staleTime: 0,
    select: (res) => {
      if (!res.success || !res.data) return EMPTY
      const ratios: Record<string, number | string> = {}
      for (const [group, info] of Object.entries(res.data)) {
        if (typeof info.ratio === 'number' || typeof info.ratio === 'string') {
          ratios[group] = info.ratio
        }
      }
      return ratios
    },
  })
  return { userGroup, ratios: data ?? EMPTY }
}

/** "×0.8"; nothing when the ratio is unknown. */
export function ratioText(ratio: number | string | undefined) {
  if (ratio == null || ratio === '') return ''
  const value = Number(ratio)
  if (!Number.isFinite(value)) return `×${ratio}`
  return `×${Number.isInteger(value) ? value : Number(value.toFixed(4))}`
}

/** What every ticket needs besides its key: stamp caption and group ratios. */
export function useKeyTicketContext() {
  const { status } = useStatus()
  const groups = useKeyGroupInfo()
  return {
    siteName: (status?.system_name as string | undefined) || 'New API',
    userGroup: groups.userGroup,
    ratios: groups.ratios,
  }
}
