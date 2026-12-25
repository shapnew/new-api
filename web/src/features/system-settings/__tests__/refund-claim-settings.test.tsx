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
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import { RefundClaimSettingsSection } from '../general/refund-claim-settings-section'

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

afterEach(() => {
  cleanup()
})

describe('RefundClaimSettingsSection', () => {
  it('adds, sorts, and saves group daily refund claim limits', async () => {
    renderWithProviders(
      <RefundClaimSettingsSection
        defaultValues={{
          enabled: true,
          tabTitle: '',
          dailyLimit: 3,
          groupDailyLimits: '{"vip":5}',
          lookbackDays: 3,
          allowEmptyReply: true,
          allowSafetyBlocked: true,
          allowTruncated: true,
        }}
        groupRatio='{"default":1,"vip":0.9,"svip":0.8}'
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Group Limit' }))

    const limitInputs = screen.getAllByLabelText('Group Daily Limit')
    expect(limitInputs).toHaveLength(2)
    fireEvent.change(limitInputs[1], { target: { value: '10' } })

    fireEvent.click(
      screen.getByRole('button', { name: 'Save refund claim settings' })
    )

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledTimes(1)
    })

    expect(mutateAsyncMock).toHaveBeenCalledWith({
      key: 'refund_claim_setting.group_daily_limits',
      value: JSON.stringify({ svip: 10, vip: 5 }),
    })
  })

  it('rejects duplicate group names before sending API request', async () => {
    renderWithProviders(
      <RefundClaimSettingsSection
        defaultValues={{
          enabled: true,
          tabTitle: '',
          dailyLimit: 3,
          groupDailyLimits: '{"vip":5}',
          lookbackDays: 3,
          allowEmptyReply: true,
          allowSafetyBlocked: true,
          allowTruncated: true,
        }}
        groupRatio='{"default":1,"vip":0.9}'
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Group Limit' }))
    const groupInputs = screen.getAllByPlaceholderText(
      'Select or enter group name'
    )
    fireEvent.change(groupInputs[1], { target: { value: 'vip' } })

    fireEvent.click(
      screen.getByRole('button', { name: 'Save refund claim settings' })
    )

    expect(
      await screen.findByText('Duplicate group in daily refund claim limits')
    ).toBeInTheDocument()
    expect(mutateAsyncMock).not.toHaveBeenCalled()
  })

  it('rejects empty group daily limit instead of coercing to 0', async () => {
    renderWithProviders(
      <RefundClaimSettingsSection
        defaultValues={{
          enabled: true,
          tabTitle: '',
          dailyLimit: 3,
          groupDailyLimits: '{"vip":5}',
          lookbackDays: 3,
          allowEmptyReply: true,
          allowSafetyBlocked: true,
          allowTruncated: true,
        }}
        groupRatio='{"default":1,"vip":0.9}'
      />
    )

    const limitInput = screen.getByLabelText('Group Daily Limit')
    fireEvent.change(limitInput, { target: { value: '' } })
    fireEvent.click(
      screen.getByRole('button', { name: 'Save refund claim settings' })
    )

    expect(
      await screen.findByText(
        'Daily refund claim limit must be between 0 and 1000'
      )
    ).toBeInTheDocument()
    expect(mutateAsyncMock).not.toHaveBeenCalled()
  })

  it('deletes the last group limit rule and saves empty JSON object', async () => {
    renderWithProviders(
      <RefundClaimSettingsSection
        defaultValues={{
          enabled: true,
          tabTitle: '',
          dailyLimit: 3,
          groupDailyLimits: '{"vip":5}',
          lookbackDays: 3,
          allowEmptyReply: true,
          allowSafetyBlocked: true,
          allowTruncated: true,
        }}
        groupRatio='{"default":1,"vip":0.9}'
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete group limit' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Save refund claim settings' })
    )

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        key: 'refund_claim_setting.group_daily_limits',
        value: '{}',
      })
    })
  })
})
