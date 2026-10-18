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
import { fetchTokenKey, getApiKeys } from '@/features/keys/api'
import type { ApiKey } from '@/features/keys/types'

/**
 * Creating a key returns no id, so the drawer finds the new key itself:
 * remember the newest id before creating, then take the newest key with a
 * larger id and the submitted name. Anything ambiguous returns null and the
 * drawer simply closes as before.
 */
export function pickCreatedKey(
  items: Pick<ApiKey, 'id' | 'name'>[],
  name: string,
  newestIdBefore: number
): number | null {
  const fresh = items.filter(
    (item) => item.id > newestIdBefore && item.name === name
  )
  if (fresh.length !== 1) return null
  return fresh[0].id
}

/** Newest key id the user has (keys are listed newest first); 0 if none. */
export async function newestKeyId(): Promise<number | null> {
  try {
    const result = await getApiKeys({ p: 1, size: 1 })
    if (!result.success) return null
    return result.data?.items?.[0]?.id ?? 0
  } catch {
    return null
  }
}

/** The full "sk-..." key of the key just created, or null. */
export async function revealCreatedKey(
  name: string,
  newestIdBefore: number
): Promise<string | null> {
  try {
    const list = await getApiKeys({ p: 1, size: 5 })
    if (!list.success) return null
    const id = pickCreatedKey(list.data?.items ?? [], name, newestIdBefore)
    if (id == null) return null
    const key = await fetchTokenKey(id)
    return key.success && key.data?.key ? `sk-${key.data.key}` : null
  } catch {
    return null
  }
}
