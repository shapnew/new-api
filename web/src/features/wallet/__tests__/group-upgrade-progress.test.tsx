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
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import { GroupUpgradeProgressCard } from '../components/group-upgrade-progress-card'
import type { GroupUpgradeProgress } from '../types'

const i18n = createInstance()

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'zh',
    fallbackLng: false,
    nsSeparator: false,
    resources: { en, zh },
    interpolation: { escapeValue: false },
  })
})

const baseTiers = [
  { group: 'vip', threshold_usd: 50, threshold_quota: 25_000_000 },
  { group: 'svip', threshold_usd: 200, threshold_quota: 100_000_000 },
]

describe('GroupUpgradeProgressCard', () => {
  it('renders nothing when progress is disabled or absent', () => {
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <GroupUpgradeProgressCard progress={undefined} />
      </I18nextProvider>
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows remaining amount, progress bar, disabled manual button, and updates copy on language switch', async () => {
    const progress: GroupUpgradeProgress = {
      enabled: true,
      include_redemption: true,
      upgrade_mode: 'manual',
      current_group: 'default',
      cumulative_quota: 15_000_000,
      eligible: true,
      protected: false,
      can_upgrade: false,
      reached_max_tier: false,
      upgraded: false,
      next_group: 'vip',
      next_threshold_usd: 50,
      next_threshold_quota: 25_000_000,
      remaining_quota: 10_000_000,
      progress_percent: 60,
      tiers: baseTiers,
    }

    render(
      <I18nextProvider i18n={i18n}>
        <GroupUpgradeProgressCard progress={progress} />
      </I18nextProvider>
    )

    expect(screen.getByText('分组自动升级')).toBeVisible()
    expect(screen.getByText('当前分组：default')).toBeVisible()
    expect(screen.getByText(/即可解锁升级至 vip/)).toBeVisible()
    expect(screen.getByText('统计已完成在线充值与兑换码额度')).toBeVisible()
    expect(screen.getByText('60%')).toBeVisible()
    expect(screen.getByRole('button', { name: '立即升级至 vip' })).toBeDisabled()
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '60'
    )

    await act(() => i18n.changeLanguage('en'))
    expect(screen.getByText('Group Auto-Upgrade')).toBeVisible()
    expect(screen.getByText('Current Group: default')).toBeVisible()
    expect(screen.getByText(/unlock the upgrade to vip/)).toBeVisible()
  })

  it('enables and triggers self-upgrade button when user meets threshold', () => {
    const onClaimUpgrade = vi.fn()
    const progress: GroupUpgradeProgress = {
      enabled: true,
      include_redemption: false,
      upgrade_mode: 'manual',
      current_group: 'default',
      cumulative_quota: 30_000_000,
      eligible: true,
      protected: false,
      can_upgrade: true,
      upgrade_target_group: 'vip',
      reached_max_tier: false,
      upgraded: false,
      next_group: 'vip',
      next_threshold_usd: 50,
      next_threshold_quota: 25_000_000,
      remaining_quota: 0,
      progress_percent: 100,
      tiers: baseTiers,
    }

    render(
      <I18nextProvider i18n={i18n}>
        <GroupUpgradeProgressCard
          progress={progress}
          onClaimUpgrade={onClaimUpgrade}
        />
      </I18nextProvider>
    )

    const btn = screen.getByRole('button', { name: '立即升级至 vip' })
    expect(btn).toBeEnabled()
    fireEvent.click(btn)
    expect(onClaimUpgrade).toHaveBeenCalledTimes(1)
  })

  it('renders max tier state when user reached highest tier', () => {
    const progress: GroupUpgradeProgress = {
      enabled: true,
      include_redemption: false,
      upgrade_mode: 'auto',
      current_group: 'svip',
      cumulative_quota: 120_000_000,
      eligible: true,
      protected: false,
      can_upgrade: false,
      reached_max_tier: true,
      upgraded: false,
      remaining_quota: 0,
      progress_percent: 100,
      tiers: baseTiers,
    }

    render(
      <I18nextProvider i18n={i18n}>
        <GroupUpgradeProgressCard progress={progress} />
      </I18nextProvider>
    )

    expect(screen.getByText('您已达到当前最高自动升级分组。')).toBeVisible()
    expect(screen.getByText('100%')).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows protected notice without progress bar for custom groups outside rules', () => {
    const progress: GroupUpgradeProgress = {
      enabled: true,
      include_redemption: false,
      upgrade_mode: 'manual',
      current_group: 'partner',
      cumulative_quota: 250_000_000,
      eligible: false,
      protected: true,
      can_upgrade: false,
      reached_max_tier: false,
      upgraded: false,
      remaining_quota: 0,
      progress_percent: 0,
      tiers: baseTiers,
    }

    render(
      <I18nextProvider i18n={i18n}>
        <GroupUpgradeProgressCard progress={progress} />
      </I18nextProvider>
    )

    expect(screen.getByText('当前分组：partner')).toBeVisible()
    expect(
      screen.getByText('您当前属于专属特殊分组，不受自动升级规则影响。')
    ).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })
})
