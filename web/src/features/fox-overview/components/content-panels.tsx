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
  CardStaggerContainer,
  CardStaggerItem,
} from '@/components/page-transition'
import { AnnouncementsPanel } from '@/features/dashboard/components/overview/announcements-panel'
import { ApiInfoPanel } from '@/features/dashboard/components/overview/api-info-panel'
import { FAQPanel } from '@/features/dashboard/components/overview/faq-panel'
import { PerformanceHealthPanel } from '@/features/dashboard/components/overview/performance-health-panel'
import { UptimePanel } from '@/features/dashboard/components/overview/uptime-panel'
import { cn } from '@/lib/utils'

import { useContentPanelVisibility } from '../hooks/use-content-panels'

interface ContentPanelsProps {
  isAdmin: boolean
  className?: string
}

/**
 * Admin-configured content from the original overview (API addresses,
 * announcements, FAQ, Uptime Kuma, and the admin health panel), reused as-is
 * below the receipt. Empty panels stay hidden: they would only say
 * "nothing here".
 */
export function ContentPanels(props: ContentPanelsProps) {
  const show = useContentPanelVisibility()
  const showLeft =
    props.isAdmin || show.apiInfo || show.announcements || show.faq
  if (!showLeft && !show.uptime) return null

  return (
    <CardStaggerContainer
      className={cn(
        'grid grid-cols-1 gap-4',
        showLeft && show.uptime && 'xl:grid-cols-[minmax(0,1fr)_22rem]',
        props.className
      )}
    >
      {showLeft && (
        <div className='grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2'>
          {props.isAdmin && (
            <CardStaggerItem className='lg:col-span-2'>
              <PerformanceHealthPanel />
            </CardStaggerItem>
          )}
          {show.apiInfo && (
            <CardStaggerItem>
              <ApiInfoPanel />
            </CardStaggerItem>
          )}
          {show.announcements && (
            <CardStaggerItem>
              <AnnouncementsPanel />
            </CardStaggerItem>
          )}
          {show.faq && (
            <CardStaggerItem>
              <FAQPanel />
            </CardStaggerItem>
          )}
        </div>
      )}
      {show.uptime && (
        <CardStaggerItem>
          <UptimePanel />
        </CardStaggerItem>
      )}
    </CardStaggerContainer>
  )
}
