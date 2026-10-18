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
import { Link, useLocation } from '@tanstack/react-router'
import { ChevronRight, Settings } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { NavGroup } from '@/components/layout/components/nav-group'
import { SidebarViewHeader } from '@/components/layout/components/sidebar-view-header'
import type { SidebarView } from '@/components/layout/types'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar'
import { useLayout } from '@/context/layout-provider'
import { SystemUpdateAction } from '@/features/system-update/system-update-action'
import { useRootNavGroups, useSidebarView } from '@/hooks/use-sidebar-view'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { MOTION_TRANSITION, MOTION_VARIANTS } from '@/lib/motion'

import { FoxSidebarUser } from './fox-sidebar-user'
import { ADMIN_GROUP_ID, adminLinksOf, isAdminPath } from './lib/sidebar-layout'

const ADMIN_VIEW_KEY = 'fox-admin'
const ROOT_VIEW_KEY = '__root'
const SYSTEM_SETTINGS_VIEW_ID = 'system-settings'

/** Back affordance for the admin list, rendered by the stock view header. */
const ADMIN_BACK: SidebarView = {
  id: ADMIN_VIEW_KEY,
  pathPattern: /$^/,
  parent: { label: 'Back to Dashboard', to: '/dashboard/overview' },
  getNavGroups: () => [],
}

function FoxSidebarBrand() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { logo } = useSystemConfig()
  const name = (status?.system_name as string | undefined) || 'New API'

  return (
    <SidebarHeader className='flex-row items-center gap-1 px-3 pt-4 pb-3 group-data-[collapsible=icon]:px-2'>
      <Link
        to='/'
        aria-label={t('Go to home')}
        className='hover:bg-sidebar-accent/60 focus-visible:ring-sidebar-ring flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 outline-none focus-visible:ring-2'
      >
        <img
          src={logo}
          alt=''
          aria-hidden='true'
          className='size-9 shrink-0 rounded-lg object-cover'
        />
        <span className='font-fox-serif text-foreground truncate text-[1.375rem] leading-tight font-semibold group-data-[collapsible=icon]:hidden'>
          {name}
        </span>
      </Link>
      {/* Admins only: version and update notice, as a compact icon. */}
      <div className='shrink-0 group-data-[collapsible=icon]:hidden empty:hidden'>
        <SystemUpdateAction presentation='version' />
      </div>
    </SidebarHeader>
  )
}

type AdminEntryProps = {
  to: string
  active: boolean
}

/** "Admin console ›" at the foot of the sidebar; opens the admin list. */
function AdminEntry(props: AdminEntryProps) {
  const { t } = useTranslation()
  const { isMobile } = useSidebar()
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={props.active}
          tooltip={t('Admin console')}
          render={<Link to={props.to} preload={isMobile ? false : undefined} />}
        >
          <Settings className='shrink-0' />
          <span className='min-w-0 flex-1 truncate'>{t('Admin console')}</span>
          <ChevronRight className='text-muted-foreground ms-auto size-4! shrink-0' />
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

/**
 * FoxAPI console sidebar (console scheme B): full height with the site's
 * logo on top, the daily entries in roomy rows, then "More"; the admin
 * console and the signed-in user sit at the foot.
 *
 * Admin pages get their own list (drill-in, like system settings already
 * does) instead of a long folded group. Every URL, role gate and
 * sidebar_modules rule comes from the existing navigation data unchanged.
 */
export function FoxAppSidebar() {
  const { t } = useTranslation()
  const { collapsible, variant } = useLayout()
  const pathname = useLocation({ select: (location) => location.pathname })
  const shouldReduce = useReducedMotion()
  const { key, view, navGroups } = useSidebarView()
  const rootGroups = useRootNavGroups()

  const adminLinks = adminLinksOf(rootGroups)
  const adminHome = adminLinks[0]?.url as string | undefined
  const inAdmin = !view && isAdminPath(pathname, adminLinks)
  const inSettings = view?.id === SYSTEM_SETTINGS_VIEW_ID
  const mainGroups = rootGroups.filter((group) => group.id !== ADMIN_GROUP_ID)

  // Inside system settings, "back" leads to the admin list it came from.
  let headerView: SidebarView | null = null
  if (inAdmin) {
    headerView = ADMIN_BACK
  } else if (view && inSettings && adminHome) {
    headerView = {
      ...view,
      parent: { label: 'Admin console', to: adminHome },
    }
  } else if (view) {
    headerView = view
  }

  let motionKey = ROOT_VIEW_KEY
  if (view) {
    motionKey = key
  } else if (inAdmin) {
    motionKey = ADMIN_VIEW_KEY
  }

  let body: React.ReactNode
  if (view) {
    body = navGroups.map((group) => (
      <NavGroup key={group.id || group.title} {...group} />
    ))
  } else if (inAdmin) {
    body = (
      <NavGroup
        id={ADMIN_VIEW_KEY}
        title={t('Admin console')}
        items={adminLinks}
      />
    )
  } else {
    body = (
      <div className='fox-root-nav flex flex-col'>
        {mainGroups.map((group, index) => (
          <Fragment key={group.id || group.title}>
            {index > 0 && <SidebarSeparator className='my-2' />}
            <NavGroup {...group} />
          </Fragment>
        ))}
      </div>
    )
  }

  return (
    <Sidebar
      collapsible={collapsible}
      variant={variant}
      className='top-0 h-svh'
    >
      <div className='fox-sidebar flex min-h-0 flex-1 flex-col'>
        <FoxSidebarBrand />
        {headerView && <SidebarViewHeader view={headerView} />}

        <SidebarContent className='py-2'>
          <AnimatePresence mode='wait' initial={false}>
            <motion.div
              key={motionKey}
              initial={
                shouldReduce ? false : MOTION_VARIANTS.sidebarSlide.initial
              }
              animate={MOTION_VARIANTS.sidebarSlide.animate}
              exit={
                shouldReduce ? undefined : MOTION_VARIANTS.sidebarSlide.exit
              }
              transition={MOTION_TRANSITION.fast}
              className='flex flex-col'
            >
              {body}
            </motion.div>
          </AnimatePresence>
        </SidebarContent>

        <SidebarFooter className='gap-1 px-2 pt-2 pb-3'>
          {adminHome && (
            <AdminEntry to={adminHome} active={inAdmin || inSettings} />
          )}
          <SidebarSeparator className='my-1' />
          <FoxSidebarUser />
        </SidebarFooter>
      </div>
      <SidebarRail />
    </Sidebar>
  )
}
