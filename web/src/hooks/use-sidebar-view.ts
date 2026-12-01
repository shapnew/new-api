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
import { useLocation } from '@tanstack/react-router'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { resolveSidebarView } from '@/components/layout/lib/sidebar-view-registry'
import type {
  NavCollapsible,
  NavGroup,
  NavItem,
  ResolvedSidebarView,
  SidebarBadges,
} from '@/components/layout/types'
import { useModelPricingIssueBadge } from '@/features/system-settings/models/pricing-issues'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { useSidebarConfig } from './use-sidebar-config'
import { useSidebarData } from './use-sidebar-data'

/** Sentinel key used for the root navigation in animation `key=` props */
const ROOT_VIEW_KEY = '__root'

/**
 * Apply role gates to the root navigation: the admin group needs an admin,
 * and `requiredRole` hides entries — including ones folded inside a
 * collapsible — for users below that role. Route guards still enforce access.
 */
export function filterRootNavGroups(
  groups: NavGroup[],
  role: number
): NavGroup[] {
  const isAdmin = role >= ROLE.ADMIN
  const allowed = (item: { requiredRole?: number }) =>
    item.requiredRole === undefined || role >= item.requiredRole
  const filterItem = (item: NavItem): NavItem[] => {
    if (!allowed(item)) return []
    if (!('items' in item) || !item.items) return [item]
    const subItems = item.items.filter(allowed)
    if (subItems.length === 0) return []
    if (subItems.length === item.items.length) return [item]
    const narrowed: NavCollapsible = { ...item, items: subItems }
    return [narrowed]
  }
  return groups
    .filter((group) => (group.id === 'admin' ? isAdmin : true))
    .map((group) => {
      const items = group.items.flatMap(filterItem)
      const unchanged =
        items.length === group.items.length &&
        items.every((item, index) => item === group.items[index])
      return unchanged ? group : { ...group, items }
    })
}

/**
 * Root navigation as the current user sees it: role gates plus the
 * admin × user `sidebar_modules` overlay. Shared by the sidebar and the
 * console top bar so both agree on which entries exist.
 */
export function useRootNavGroups(badges: SidebarBadges = {}): NavGroup[] {
  const userRole = useAuthStore((s) => s.auth.user?.role)
  const rootSidebarData = useSidebarData(badges)
  const configFilteredRoot = useSidebarConfig(rootSidebarData.navGroups)

  return useMemo<NavGroup[]>(
    () => filterRootNavGroups(configFilteredRoot, userRole ?? ROLE.GUEST),
    [configFilteredRoot, userRole]
  )
}

/**
 * Resolve the active sidebar view for the current location.
 *
 * - Returns the matching nested {@link SidebarView} (with its nav
 *   groups) when the URL belongs to a registered drill-in workspace.
 * - Otherwise returns the root navigation, narrowed by:
 *     · admin-only group visibility (role-based);
 *     · `useSidebarConfig` (admin × user `sidebar_modules` overlay).
 *
 * Nested views are intentionally NOT passed through `useSidebarConfig`
 * — those filters target known dashboard URLs only, and gating is
 * already enforced at the route level (`beforeLoad` redirects).
 */
export function useSidebarView(): ResolvedSidebarView {
  const { t } = useTranslation()
  const pathname = useLocation({ select: (l) => l.pathname })
  const modelPricingBadge = useModelPricingIssueBadge()
  const badges: SidebarBadges = { modelPricing: modelPricingBadge }
  const rootNavGroups = useRootNavGroups(badges)

  const view = resolveSidebarView(pathname)

  if (view) {
    return {
      key: view.id,
      view,
      navGroups: view.getNavGroups(t, badges),
    }
  }

  return {
    key: ROOT_VIEW_KEY,
    view: null,
    navGroups: rootNavGroups,
  }
}
