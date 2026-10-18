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
import type { LinkProps } from '@tanstack/react-router'

import { normalizeHref } from '@/components/layout/lib/url-utils'
import type { NavGroup, NavLink } from '@/components/layout/types'

type AnyUrl = LinkProps['to'] | (string & {})

/** Group id of the admin entries in the root navigation. */
export const ADMIN_GROUP_ID = 'admin'

function urlString(url: AnyUrl | undefined): string | null {
  return typeof url === 'string' ? normalizeHref(url) : null
}

/**
 * The admin group holds one collapsible ("Admin console") whose children are
 * the admin pages. Flatten it into plain links for the admin drill-in list.
 */
export function adminLinksOf(groups: NavGroup[]): NavLink[] {
  const admin = groups.find((group) => group.id === ADMIN_GROUP_ID)
  if (!admin) return []
  return admin.items.flatMap((item): NavLink[] => {
    if ('items' in item && item.items) return item.items as NavLink[]
    if ('url' in item && item.url) return [item as NavLink]
    return []
  })
}

/** True when any root entry, including folded children, links to `url`. */
export function navHasUrl(groups: NavGroup[], url: string): boolean {
  const target = normalizeHref(url)
  return groups.some((group) =>
    group.items.some((item) => {
      if ('items' in item && item.items) {
        return item.items.some((child) => urlString(child.url) === target)
      }
      return 'url' in item && urlString(item.url) === target
    })
  )
}

/**
 * The console top bar shares its links with the public header. When the
 * sidebar already lists the model square, drop it from the top bar so it
 * does not appear twice. The public header keeps it: visitors have no sidebar.
 */
export function dedupeTopNav<T extends { href: string }>(
  links: T[],
  groups: NavGroup[]
): T[] {
  if (!navHasUrl(groups, '/pricing')) return links
  return links.filter((link) => normalizeHref(link.href) !== '/pricing')
}

function matchesPrefix(pathname: string, url: AnyUrl | undefined): boolean {
  const base = urlString(url)
  if (!base) return false
  return pathname === base || pathname.startsWith(`${base}/`)
}

/**
 * True when the current page is one of the admin pages (or below one), so
 * the sidebar should show the admin list instead of the console list.
 */
export function isAdminPath(pathname: string, links: NavLink[]): boolean {
  const path = normalizeHref(pathname)
  return links.some(
    (link) =>
      matchesPrefix(path, link.url) ||
      (link.activeUrls ?? []).some((url) => matchesPrefix(path, url))
  )
}
