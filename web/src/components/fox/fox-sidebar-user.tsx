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
import { ChevronsUpDown } from 'lucide-react'
import { useMemo } from 'react'

import { ProfileDropdown } from '@/components/profile-dropdown'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useUserDisplay } from '@/hooks/use-user-display'
import { getUserAvatarFallback, getUserAvatarStyle } from '@/lib/avatar'
import { useAuthStore } from '@/stores/auth-store'

/**
 * The signed-in user at the foot of the sidebar. It opens the same account
 * menu as the avatar in the top bar (profile, security, wallet, sign out).
 */
export function FoxSidebarUser() {
  const user = useAuthStore((state) => state.auth.user)
  const { displayName, roleLabel } = useUserDisplay(user)
  const { isMobile } = useSidebar()
  const avatarName = user?.username || displayName
  const avatarStyle = useMemo(
    () => getUserAvatarStyle(avatarName),
    [avatarName]
  )

  if (!user) return null

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <ProfileDropdown
          side={isMobile ? 'top' : 'right'}
          align='end'
          trigger={
            <SidebarMenuButton
              size='lg'
              tooltip={displayName}
              className='data-popup-open:bg-sidebar-accent'
            />
          }
        >
          <Avatar className='size-8 shrink-0'>
            <AvatarFallback
              className='text-xs font-semibold text-white'
              style={avatarStyle}
            >
              {getUserAvatarFallback(avatarName)}
            </AvatarFallback>
          </Avatar>
          <span className='grid min-w-0 flex-1 text-start leading-tight'>
            <span className='text-foreground truncate text-[15px] font-medium'>
              {displayName}
            </span>
            <span className='text-muted-foreground truncate text-xs'>
              {roleLabel}
            </span>
          </span>
          <ChevronsUpDown className='text-muted-foreground ms-auto size-4 shrink-0' />
        </ProfileDropdown>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
