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
import { API_KEY_STATUS } from '@/features/keys/constants'
import type { ApiKey } from '@/features/keys/types'

export type KeySearchTarget = { name: string; token: string }

/**
 * One search box for the keys page: text that starts with "sk-" searches by
 * key (the backend strips the prefix), anything else searches by name.
 * Matching rules stay the backend's (exact, or % as a wildcard).
 */
export function routeKeySearch(input: string): KeySearchTarget {
  const value = input.trim()
  if (/^sk-/i.test(value)) return { name: '', token: value }
  return { name: value, token: '' }
}

/** The search box shows whichever filter is active. */
export function keySearchValue(name: string | undefined, token: string) {
  return token || name || ''
}

export type KeyStateAction = 'disable' | 'enable' | 'renew' | 'top-up'

/**
 * The quick action on a ticket. A key that is past its expiry or out of
 * quota cannot be used even if enabled, and the backend refuses to enable
 * an expired or exhausted key, so those offer "renew" / "add quota" (both
 * open the editor). Saving the editor does not change the status, so once
 * the date or quota is fixed the action turns back into "enable".
 */
export function keyStateAction(
  apiKey: Pick<
    ApiKey,
    'status' | 'expired_time' | 'unlimited_quota' | 'remain_quota'
  >,
  now: number
): KeyStateAction {
  if (apiKey.status === API_KEY_STATUS.ENABLED) return 'disable'
  if (apiKey.expired_time !== -1 && apiKey.expired_time * 1000 <= now) {
    return 'renew'
  }
  if (!apiKey.unlimited_quota && apiKey.remain_quota <= 0) return 'top-up'
  return 'enable'
}

export type KeyQuota = {
  limited: boolean
  remaining: number
  used: number
  total: number
  /** Remaining share of the total, 0-100 (0 when unlimited). */
  percent: number
}

/** Same arithmetic as the keys table: total = used + remaining. */
export function keyQuota(
  apiKey: Pick<ApiKey, 'unlimited_quota' | 'used_quota' | 'remain_quota'>
): KeyQuota {
  const used = apiKey.used_quota
  const remaining = apiKey.remain_quota
  const total = used + remaining
  const limited = !apiKey.unlimited_quota
  const percent =
    limited && total > 0
      ? Math.min(100, Math.max(0, (remaining / total) * 100))
      : 0
  return { limited, remaining, used, total, percent }
}

export type KeyExpiry = 'never' | 'active' | 'expired'

export function keyExpiry(expiredTime: number, now: number): KeyExpiry {
  if (expiredTime === -1) return 'never'
  return expiredTime * 1000 <= now ? 'expired' : 'active'
}

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000

/** Not used for about three months: worth a second look. */
export function isStaleKey(accessedTime: number, now: number) {
  return accessedTime > 0 && accessedTime * 1000 < now - THREE_MONTHS_MS
}
