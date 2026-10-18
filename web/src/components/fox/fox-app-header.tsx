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
import { useTranslation } from 'react-i18next'

import { ConfigDrawer } from '@/components/config-drawer'
import { LanguageSwitcher } from '@/components/language-switcher'
import { Header } from '@/components/layout/components/header'
import { SystemBrand } from '@/components/layout/components/system-brand'
import { TopNav } from '@/components/layout/components/top-nav'
import { defaultTopNavLinks } from '@/components/layout/config/top-nav.config'
import type { TopNavLink } from '@/components/layout/types'
import { NotificationPopover } from '@/components/notification-popover'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { useSidebar } from '@/components/ui/sidebar'
import { useLayout } from '@/context/layout-provider'
import { useNotifications } from '@/hooks/use-notifications'
import { useRootNavGroups } from '@/hooks/use-sidebar-view'
import { useTopNavLinks } from '@/hooks/use-top-nav-links'

import { dedupeTopNav } from './lib/sidebar-layout'

/**
 * Console top bar for the FoxAPI layout. The brand lives in the sidebar, so
 * the bar opens with search; site links (home, rankings, docs…) stay on the
 * right. The model square is left to the sidebar so it is not listed twice,
 * and the account avatar only shows here when the sidebar is out of view.
 */
export function FoxAppHeader() {
  const { t } = useTranslation()
  const dynamicLinks = useTopNavLinks()
  const rootGroups = useRootNavGroups()
  const notifications = useNotifications()
  const { isMobile, state } = useSidebar()
  const { collapsible } = useLayout()

  const siteLinks: TopNavLink[] =
    dynamicLinks.length > 0 ? dynamicLinks : defaultTopNavLinks
  const links = dedupeTopNav(siteLinks, rootGroups)
  const sidebarHidden =
    isMobile || (state === 'collapsed' && collapsible === 'offcanvas')

  return (
    <Header className='bg-background/80 supports-[backdrop-filter]:bg-background/65 backdrop-blur'>
      <div className='flex min-w-0 items-center md:hidden'>
        <SystemBrand variant='inline' />
      </div>
      <Search
        placeholder={t('Search')}
        className='hidden h-9 rounded-xl md:flex md:w-64 lg:w-80 xl:w-96'
      />

      <div className='ms-auto flex shrink-0 items-center gap-1 sm:gap-2'>
        <div className='me-1 hidden lg:block'>
          <TopNav links={links} />
        </div>
        <Search className='w-8 flex-none md:hidden [&>span]:hidden' />
        <NotificationPopover
          open={notifications.popoverOpen}
          onOpenChange={notifications.setPopoverOpen}
          unreadCount={notifications.unreadCount}
          activeTab={notifications.activeTab}
          onTabChange={notifications.setActiveTab}
          notice={notifications.notice}
          announcements={notifications.announcements}
          loading={notifications.loading}
        />
        <LanguageSwitcher />
        <ConfigDrawer />
        {sidebarHidden && <ProfileDropdown />}
      </div>
    </Header>
  )
}
