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
import {
  Activity,
  Box,
  ClipboardList,
  CreditCard,
  FileText,
  FlaskConical,
  Key,
  LayoutDashboard,
  LayoutGrid,
  ListTodo,
  HandCoins,
  MessageSquare,
  Network,
  PlugZap,
  Radio,
  RotateCcw,
  ServerCog,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Ticket,
  User,
  Users,
  Wallet,
  Workflow,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { SidebarBadges, SidebarData } from '@/components/layout/types'
import { useCommissionConfig } from '@/features/commission/hooks'
import { useStatus } from '@/hooks/use-status'
import { getModuleAccessFromStatus } from '@/lib/nav-modules'
import {
  isSafeRechargeStoreUrl,
  resolveRechargeStoreConfig,
} from '@/lib/recharge-store'
import { resolveRefundClaimConfig } from '@/lib/refund-claims'
import { ROLE } from '@/lib/roles'
import { useSystemConfigStore } from '@/stores/system-config-store'

/**
 * Root navigation groups for the application sidebar.
 *
 * FoxAPI layout: the six things people use every day sit at the top level;
 * everything else is folded into a "More" group and, for admins, an "Admin"
 * group. Every URL, module mapping and role requirement is unchanged, so the
 * admin × user sidebar_modules visibility rules keep working as before.
 *
 * These are shown when the URL does not match any nested sidebar view
 * registered in `layout/lib/sidebar-view-registry.ts`.
 */
export function useSidebarData(badges: SidebarBadges = {}): SidebarData {
  const { t } = useTranslation()
  const { commissionEnabled } = useCommissionConfig()
  const { status } = useStatus()
  const pricing = getModuleAccessFromStatus(status, 'pricing')

  const storedRechargeStore = useSystemConfigStore(
    (state) => state.config.rechargeStore
  )
  const storedRefundClaim = useSystemConfigStore(
    (state) => state.config.refundClaim
  )
  const rechargeStore = resolveRechargeStoreConfig(status, storedRechargeStore)
  const refundClaim = resolveRefundClaimConfig(status, storedRefundClaim)
  const refundClaimTitle = refundClaim.tabTitle.trim() || t('Refund Claims')

  const rechargeStoreTitle = rechargeStore.title.trim() || t('Membership Recharge')
  let rechargeStoreItem:
    | {
        title: string
        url: string
        external?: boolean
        icon: typeof ShoppingBag
      }
    | null = null
  if (rechargeStore.enabled && isSafeRechargeStoreUrl(rechargeStore.url)) {
    rechargeStoreItem =
      rechargeStore.displayMode === 'external'
        ? {
            title: rechargeStoreTitle,
            url: rechargeStore.url.trim(),
            external: true,
            icon: ShoppingBag,
          }
        : {
            title: rechargeStoreTitle,
            url: '/recharge-store',
            icon: ShoppingBag,
          }
  }

  return {
    navGroups: [
      {
        id: 'general',
        title: t('Console'),
        items: [
          {
            title: t('Overview'),
            url: '/dashboard/overview',
            icon: Activity,
          },
          {
            title: t('API Keys'),
            url: '/keys',
            icon: Key,
          },
          {
            title: t('Wallet'),
            url: '/wallet',
            icon: Wallet,
          },
          ...(rechargeStoreItem ? [rechargeStoreItem] : []),
          {
            title: t('Usage Logs'),
            url: '/usage-logs/common',
            icon: FileText,
          },
          ...(refundClaim.enabled
            ? [
                {
                  title: refundClaimTitle,
                  url: '/refund-claims',
                  icon: RotateCcw,
                },
              ]
            : []),
          ...(pricing.enabled
            ? [
                {
                  title: t('Model Square'),
                  url: '/pricing',
                  icon: Store,
                },
              ]
            : []),
          {
            title: t('Playground'),
            url: '/playground',
            icon: FlaskConical,
          },
        ],
      },
      {
        id: 'more',
        title: t('More'),
        items: [
          {
            title: t('Chat'),
            icon: MessageSquare,
            type: 'chat-presets',
          },
          {
            title: t('More features'),
            icon: LayoutGrid,
            items: [
              {
                title: t('Dashboard'),
                url: '/dashboard/models',
                icon: LayoutDashboard,
              },
              {
                title: t('Audit Logs'),
                url: '/usage-logs/audit',
                icon: ClipboardList,
              },
              {
                title: t('Task Logs'),
                url: '/usage-logs/task',
                activeUrls: ['/usage-logs/drawing'],
                configUrls: ['/usage-logs/drawing', '/usage-logs/task'],
                icon: ListTodo,
              },
              ...(commissionEnabled
                ? [
                    {
                      title: t('Commission Center'),
                      url: '/commission',
                      icon: HandCoins,
                    },
                  ]
                : []),
              {
                title: t('Profile'),
                url: '/profile',
                icon: User,
              },
              {
                title: t('Security & Access'),
                url: '/security',
                icon: ShieldCheck,
              },
            ],
          },
        ],
      },
      {
        id: 'admin',
        title: t('Admin'),
        items: [
          {
            title: t('Admin console'),
            icon: Settings,
            items: [
              {
                title: t('Channels'),
                url: '/channels',
                icon: Radio,
              },
              {
                title: t('Models'),
                url: '/models/metadata',
                icon: Box,
              },
              {
                title: t('Model Endpoint Mapping'),
                url: '/system-settings/models/model-endpoint-rules',
                icon: Network,
                requiredRole: ROLE.SUPER_ADMIN,
              },
              {
                title: t('Users'),
                url: '/users',
                icon: Users,
              },
              {
                title: t('Redemption Codes'),
                url: '/redemption-codes',
                icon: Ticket,
              },
              {
                title: t('Subscriptions'),
                url: '/subscriptions',
                icon: CreditCard,
              },
              {
                title: t('System Info'),
                url: '/system-info',
                icon: ServerCog,
                requiredRole: ROLE.SUPER_ADMIN,
              },
              {
                title: t('Plugins'),
                url: '/task-plugins',
                icon: PlugZap,
                requiredRole: ROLE.SUPER_ADMIN,
              },
              {
                title: t('Request processing'),
                url: '/request-processing',
                icon: Workflow,
                requiredRole: ROLE.SUPER_ADMIN,
              },
              {
                title: t('System Settings'),
                url: '/system-settings/site',
                activeUrls: ['/system-settings'],
                icon: Settings,
                requiredRole: ROLE.SUPER_ADMIN,
                // Model pricing lives in System Settings.
                badge: badges.modelPricing,
              },
            ],
          },
        ],
      },
    ],
  }
}
