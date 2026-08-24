import { CommissionSettingsSection } from './commission-settings-section'
import { RulesSection } from './rules-section'
import type { CommissionSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'

const COMMISSION_SECTIONS = [
  {
    id: 'settings',
    titleKey: 'Commission Settings',
    descriptionKey: 'Configure commission toggle, levels, settlement and anti-fraud',
    build: (settings: CommissionSettings) => <CommissionSettingsSection defaultValues={settings} />,
  },
  {
    id: 'rules',
    titleKey: 'Commission Rules',
    descriptionKey: 'Manage commission rates, thresholds and limits',
    build: (settings: CommissionSettings) => <RulesSection maxLevel={settings.CommissionMaxLevel} />,
  },
] as const

export type CommissionSectionId = (typeof COMMISSION_SECTIONS)[number]['id']

const commissionRegistry = createSectionRegistry<CommissionSectionId, CommissionSettings>({
  sections: COMMISSION_SECTIONS,
  defaultSection: 'settings',
  basePath: '/system-settings/commission',
  urlStyle: 'path',
})

export const COMMISSION_SECTION_IDS = commissionRegistry.sectionIds
export const COMMISSION_DEFAULT_SECTION = commissionRegistry.defaultSection
export const getCommissionSectionNavItems = commissionRegistry.getSectionNavItems
export const getCommissionSectionContent = commissionRegistry.getSectionContent
export const getCommissionSectionMeta = commissionRegistry.getSectionMeta
