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
import { describe, expect, it } from 'vitest'

import type { NavGroup } from '@/components/layout/types'

import {
  adminLinksOf,
  dedupeTopNav,
  isAdminPath,
  navHasUrl,
} from '../sidebar-layout'

const groups: NavGroup[] = [
  {
    id: 'general',
    title: 'Console',
    items: [
      { title: 'Overview', url: '/dashboard/overview' },
      { title: 'Model Square', url: '/pricing' },
    ],
  },
  {
    id: 'more',
    title: 'More',
    items: [
      {
        title: 'More features',
        items: [{ title: 'Profile', url: '/profile' }],
      },
    ],
  },
  {
    id: 'admin',
    title: 'Admin',
    items: [
      {
        title: 'Admin console',
        items: [
          { title: 'Channels', url: '/channels' },
          { title: 'Users', url: '/users' },
          {
            title: 'System Settings',
            url: '/system-settings/site',
            activeUrls: ['/system-settings'],
          },
        ],
      },
    ],
  },
]

const topLinks = [
  { title: 'Home', href: '/' },
  { title: 'Console', href: '/dashboard' },
  { title: 'Model Square', href: '/pricing' },
  { title: 'Rankings', href: '/rankings' },
]

describe('sidebar layout helpers', () => {
  it('finds links at the top level and inside folded groups', () => {
    expect(navHasUrl(groups, '/pricing')).toBe(true)
    expect(navHasUrl(groups, '/profile')).toBe(true)
    expect(navHasUrl(groups, '/pricing/')).toBe(true)
    expect(navHasUrl(groups, '/rankings')).toBe(false)
  })

  it('drops the model square from the top bar only while the sidebar lists it', () => {
    expect(dedupeTopNav(topLinks, groups).map((link) => link.href)).toEqual([
      '/',
      '/dashboard',
      '/rankings',
    ])
    const withoutPricing = groups.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !('url' in item) || item.url !== '/pricing'
      ),
    }))
    expect(dedupeTopNav(topLinks, withoutPricing)).toEqual(topLinks)
  })

  it('flattens the admin collapsible into its pages', () => {
    expect(adminLinksOf(groups).map((link) => link.url)).toEqual([
      '/channels',
      '/users',
      '/system-settings/site',
    ])
    expect(adminLinksOf(groups.slice(0, 2))).toEqual([])
  })

  it('recognises admin pages and the pages below them', () => {
    const links = adminLinksOf(groups)
    expect(isAdminPath('/channels', links)).toBe(true)
    expect(isAdminPath('/channels/', links)).toBe(true)
    expect(isAdminPath('/users/42', links)).toBe(true)
    expect(isAdminPath('/system-settings/payment', links)).toBe(true)
    expect(isAdminPath('/channelsx', links)).toBe(false)
    expect(isAdminPath('/dashboard/overview', links)).toBe(false)
    expect(isAdminPath('/keys', [])).toBe(false)
  })
})
