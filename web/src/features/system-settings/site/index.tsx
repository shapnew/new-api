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
  DEFAULT_QQ_SUPPORT_GROUP_NUMBER,
  DEFAULT_QQ_SUPPORT_GROUP_QR_CODE,
} from '@/lib/qq-support-group'
import { DEFAULT_RECHARGE_STORE_URL } from '@/lib/recharge-store'

import { SettingsPage } from '../components/settings-page'
import type { SiteSettings } from '../types'
import {
  SITE_DEFAULT_SECTION,
  getSiteSectionContent,
  getSiteSectionMeta,
} from './section-registry.tsx'

const defaultSiteSettings: SiteSettings = {
  Notice: '',
  SystemName: 'New API',
  Logo: '',
  Footer: '',
  About: '',
  HomePageContent: '',
  ServerAddress: '',
  TaskPublicAddress: '',
  'general_setting.docs_link': '',
  'general_setting.qq_support_group_enabled': true,
  'general_setting.qq_support_group_number': DEFAULT_QQ_SUPPORT_GROUP_NUMBER,
  'general_setting.qq_support_group_qr_code': DEFAULT_QQ_SUPPORT_GROUP_QR_CODE,
  'general_setting.recharge_store_enabled': false,
  'general_setting.recharge_store_title': '',
  'general_setting.recharge_store_url': DEFAULT_RECHARGE_STORE_URL,
  'general_setting.recharge_store_display_mode': 'embed',
  'legal.user_agreement': '',
  'legal.privacy_policy': '',
  HeaderNavModules: '',
  SidebarModulesAdmin: '',
}

export function SiteSettings() {
  return (
    <SettingsPage
      routePath='/_authenticated/system-settings/site/$section'
      defaultSettings={defaultSiteSettings}
      defaultSection={SITE_DEFAULT_SECTION}
      getSectionContent={getSiteSectionContent}
      getSectionMeta={getSiteSectionMeta}
    />
  )
}
