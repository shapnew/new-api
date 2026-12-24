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
import { CommandMenu } from '@/components/command-menu'
import { FoxAppHeader } from '@/components/fox/fox-app-header'
import { FoxAppSidebar } from '@/components/fox/fox-app-sidebar'
import { MobileTabBar } from '@/components/fox/mobile-tab-bar'
import { AnimatedOutlet } from '@/components/page-transition'
import { QQSupportGroup } from '@/components/qq-support-group'
import { SkipToMain } from '@/components/skip-to-main'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { LayoutProvider } from '@/context/layout-provider'
import { SearchProvider } from '@/context/search-provider'
import { getCookie } from '@/lib/cookies'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

type AuthenticatedLayoutProps = {
  children?: React.ReactNode
}

/**
 * FoxAPI console shell (console scheme B): a full-height sidebar carrying
 * the brand, and a content column with its own top bar above the page.
 */
export function AuthenticatedLayout(props: AuthenticatedLayoutProps) {
  const defaultOpen = getCookie('sidebar_state') !== 'false'
  const signedIn = useAuthStore((s) => !!s.auth.user)
  // Unmount pages on sign-out, otherwise their queries refetch and toast "Session expired!" / "invalid access token"
  if (!signedIn) return null

  return (
    <LayoutProvider>
      <SearchProvider>
        <SidebarProvider
          defaultOpen={defaultOpen}
          style={{ '--sidebar-width': '15rem' } as React.CSSProperties}
          // Keep floating buttons above the page footer (pagination, height
          // published by SectionPageLayout) and, on phones, the bottom tab bar.
          className={cn(
            '[--floating-bottom-offset:var(--fox-page-footer-height,0px)]',
            'max-md:[--floating-bottom-offset:calc(3.5rem+env(safe-area-inset-bottom)+var(--fox-page-footer-height,0px))]'
          )}
        >
          <SkipToMain />
          <FoxAppSidebar />
          <SidebarInset
            id='content'
            className={cn(
              '@container/content [--app-header-height:3.5rem]',
              'h-svh min-h-0 overflow-hidden',
              'peer-data-[variant=inset]:h-[calc(100svh-(var(--spacing)*4))]',
              // Room for the FoxAPI bottom tab bar on phones.
              'max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))]'
            )}
          >
            <FoxAppHeader />
            {props.children ?? <AnimatedOutlet />}
          </SidebarInset>
          <MobileTabBar />
          <QQSupportGroup />
        </SidebarProvider>
        <CommandMenu />
      </SearchProvider>
    </LayoutProvider>
  )
}
