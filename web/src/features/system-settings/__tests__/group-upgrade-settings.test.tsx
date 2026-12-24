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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import { GroupUpgradeSettingsSection } from '../general/group-upgrade-settings-section'

const { mutateAsyncMock, toastErrorMock } = vi.hoisted(() => ({
  mutateAsyncMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../hooks/use-update-option', () => ({
  useUpdateOption: () => ({
    mutateAsync: mutateAsyncMock,
    isPending: false,
  }),
}))

vi.mock('../components/form-navigation-guard', () => ({
  FormNavigationGuard: () => null,
}))

vi.mock('../components/settings-page-context', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../components/settings-page-context')>()
  return {
    ...actual,
    SettingsPageFormActions: (props: {
      onSave: () => void
      isSaveDisabled?: boolean
      saveLabel?: string
    }) => (
      <button
        type='button'
        disabled={props.isSaveDisabled}
        onClick={props.onSave}
      >
        {props.saveLabel ?? 'Save'}
      </button>
    ),
  }
})

vi.mock('sonner', () => ({
  toast: {
    error: toastErrorMock,
    info: vi.fn(),
    success: vi.fn(),
  },
}))

const i18n = createInstance()

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
    </QueryClientProvider>
  )
}

beforeEach(async () => {
  mutateAsyncMock.mockReset()
  mutateAsyncMock.mockResolvedValue({ success: true })
  toastErrorMock.mockReset()

  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: false,
    nsSeparator: false,
    resources: { en, zh },
    interpolation: { escapeValue: false },
  })
})

describe('GroupUpgradeSettingsSection', () => {
  it('adds, sorts, and saves group upgrade rules along with switches', async () => {
    renderWithProviders(
      <GroupUpgradeSettingsSection
        defaultValues={{
          enabled: false,
          includeRedemption: false,
          rules: '[{"group":"svip","threshold_usd":200}]',
        }}
        groupRatio='{"default":1,"vip":0.9,"svip":0.8}'
      />
    )

    const enableSwitch = screen.getByRole('switch', {
      name: 'Enable Automatic Group Upgrade',
    })
    expect(
      screen.getByRole('combobox', { name: 'Upgrade Trigger Mode' })
    ).toHaveTextContent('User self-service button')
    fireEvent.click(enableSwitch)

    const redemptionSwitch = screen.getByRole('switch', {
      name: 'Include Redemption Codes',
    })
    fireEvent.click(redemptionSwitch)

    fireEvent.click(screen.getByRole('button', { name: 'Add Upgrade Tier' }))

    const thresholdInputs = screen.getAllByLabelText(
      'Cumulative Top-Up Threshold (USD)'
    )
    expect(thresholdInputs).toHaveLength(2)
    fireEvent.change(thresholdInputs[1], { target: { value: '50' } })

    fireEvent.click(
      screen.getByRole('button', { name: 'Save group auto-upgrade settings' })
    )

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledTimes(3)
    })

    expect(mutateAsyncMock).toHaveBeenNthCalledWith(1, {
      key: 'group_upgrade_setting.enabled',
      value: 'true',
    })
    expect(mutateAsyncMock).toHaveBeenNthCalledWith(2, {
      key: 'group_upgrade_setting.include_redemption',
      value: 'true',
    })
    expect(mutateAsyncMock).toHaveBeenNthCalledWith(3, {
      key: 'group_upgrade_setting.rules',
      value: JSON.stringify([
        { group: 'vip', threshold_usd: 50 },
        { group: 'svip', threshold_usd: 200 },
      ]),
    })
  })

  it('rejects duplicate threshold before sending API request', async () => {
    renderWithProviders(
      <GroupUpgradeSettingsSection
        defaultValues={{
          enabled: true,
          includeRedemption: false,
          rules: '[{"group":"vip","threshold_usd":100}]',
        }}
        groupRatio='{"default":1,"vip":0.9,"svip":0.8}'
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Upgrade Tier' }))
    const thresholdInputs = screen.getAllByLabelText(
      'Cumulative Top-Up Threshold (USD)'
    )
    fireEvent.change(thresholdInputs[1], { target: { value: '100' } })

    fireEvent.click(
      screen.getByRole('button', { name: 'Save group auto-upgrade settings' })
    )

    expect(toastErrorMock).toHaveBeenCalledWith(
      'Duplicate upgrade threshold in rules'
    )
    expect(mutateAsyncMock).not.toHaveBeenCalled()
  })
})
