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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import { CheckinSettingsSection } from '../general/checkin-settings-section'

const { mutateAsyncMock } = vi.hoisted(() => ({
  mutateAsyncMock: vi.fn(),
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
    error: vi.fn(),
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

describe('CheckinSettingsSection', () => {
  it('saves updated minTopUpUsd threshold and includeRedemption toggle', async () => {
    renderWithProviders(
      <CheckinSettingsSection
        defaultValues={{
          enabled: true,
          minQuota: 1000,
          maxQuota: 10000,
          minTopUpUsd: 5,
          includeRedemption: false,
        }}
      />
    )

    const thresholdInput = screen.getByLabelText(
      'Minimum Cumulative Top-Up for Check-in (USD)'
    )
    fireEvent.change(thresholdInput, { target: { value: '10' } })

    const redemptionSwitch = screen.getByRole('switch', {
      name: 'Include Redemption Codes',
    })
    fireEvent.click(redemptionSwitch)

    fireEvent.click(
      screen.getByRole('button', { name: 'Save check-in settings' })
    )

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledTimes(2)
    })

    expect(mutateAsyncMock).toHaveBeenNthCalledWith(1, {
      key: 'checkin_setting.min_topup_usd',
      value: '10',
    })
    expect(mutateAsyncMock).toHaveBeenNthCalledWith(2, {
      key: 'checkin_setting.include_redemption',
      value: 'true',
    })
  })

  it('rejects empty threshold input instead of coercing to 0', async () => {
    renderWithProviders(
      <CheckinSettingsSection
        defaultValues={{
          enabled: true,
          minQuota: 1000,
          maxQuota: 10000,
          minTopUpUsd: 5,
          includeRedemption: false,
        }}
      />
    )

    const thresholdInput = screen.getByLabelText(
      'Minimum Cumulative Top-Up for Check-in (USD)'
    )
    fireEvent.change(thresholdInput, { target: { value: '' } })

    fireEvent.click(
      screen.getByRole('button', { name: 'Save check-in settings' })
    )

    expect(
      await screen.findByText(
        'Check-in minimum top-up threshold must be a non-negative number'
      )
    ).toBeInTheDocument()
    expect(mutateAsyncMock).not.toHaveBeenCalled()
  })

  it('rejects maxQuota lower than minQuota', async () => {
    renderWithProviders(
      <CheckinSettingsSection
        defaultValues={{
          enabled: true,
          minQuota: 1000,
          maxQuota: 10000,
          minTopUpUsd: 5,
          includeRedemption: false,
        }}
      />
    )

    fireEvent.change(screen.getByLabelText('Maximum check-in quota'), {
      target: { value: '500' },
    })

    fireEvent.click(
      screen.getByRole('button', { name: 'Save check-in settings' })
    )

    expect(
      await screen.findByText(
        'Maximum check-in quota must be greater than or equal to minimum check-in quota'
      )
    ).toBeInTheDocument()
    expect(mutateAsyncMock).not.toHaveBeenCalled()
  })
})
