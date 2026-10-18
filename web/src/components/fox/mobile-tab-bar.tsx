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
import { Link, useLocation, type LinkProps } from '@tanstack/react-router'
import {
  Activity,
  FileText,
  Key,
  Menu,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useSidebar } from '@/components/ui/sidebar'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { cn } from '@/lib/utils'

interface TabLinkProps {
  to: LinkProps['to'] | (string & {})
  match: string
  label: string
  icon: LucideIcon
  configUrl: string
}

const TAB_CLASS =
  'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors'

function TabLink(props: TabLinkProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const visible = useIsSidebarModuleVisible(props.configUrl)
  if (!visible) return null
  const active = pathname.startsWith(props.match)
  return (
    <Link
      to={props.to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        TAB_CLASS,
        active ? 'text-fox-clay-ink' : 'text-muted-foreground'
      )}
    >
      <props.icon className='size-5' aria-hidden='true' />
      <span className='max-w-full truncate'>{props.label}</span>
    </Link>
  )
}

/**
 * Bottom tab bar for phones: the four most-used console pages plus "More",
 * which opens the full sidebar. Hidden from md upwards. The same
 * sidebar_modules visibility rules as the sidebar apply to every tab.
 */
export function MobileTabBar() {
  const { t } = useTranslation()
  const { setOpenMobile } = useSidebar()
  return (
    <nav
      aria-label={t('Quick navigation')}
      className='bg-background border-border fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-bottom))] border-t pb-[env(safe-area-inset-bottom)] md:hidden'
    >
      <TabLink
        to='/dashboard/overview'
        match='/dashboard'
        label={t('Overview')}
        icon={Activity}
        configUrl='/dashboard/overview'
      />
      <TabLink
        to='/keys'
        match='/keys'
        label={t('API Keys')}
        icon={Key}
        configUrl='/keys'
      />
      <TabLink
        to='/wallet'
        match='/wallet'
        label={t('Wallet')}
        icon={Wallet}
        configUrl='/wallet'
      />
      <TabLink
        to='/usage-logs/common'
        match='/usage-logs'
        label={t('Usage Logs')}
        icon={FileText}
        configUrl='/usage-logs/common'
      />
      <Button
        type='button'
        variant='ghost'
        onClick={() => setOpenMobile(true)}
        className={cn(
          TAB_CLASS,
          'text-muted-foreground h-full rounded-none font-normal hover:bg-transparent dark:hover:bg-transparent'
        )}
      >
        <Menu className='size-5' aria-hidden='true' />
        <span>{t('More')}</span>
      </Button>
    </nav>
  )
}
