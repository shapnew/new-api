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
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import {
  isSafeQQSupportQRCodeUrl,
  isValidQQSupportQRCodeInput,
} from '@/lib/qq-support-group'
import { mapStatusDataToConfig } from '@/lib/status-query'
import {
  DEFAULT_QQ_SUPPORT_GROUP_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { QQSupportGroup } from '../../qq-support-group'

describe('QQSupportGroup', () => {
  beforeEach(() => {
    useSystemConfigStore.getState().setConfig({
      qqSupportGroup: { ...DEFAULT_QQ_SUPPORT_GROUP_CONFIG },
    })
  })

  afterEach(() => {
    cleanup()
    useSystemConfigStore.getState().setConfig({
      qqSupportGroup: { ...DEFAULT_QQ_SUPPORT_GROUP_CONFIG },
    })
  })

  test('moves the launcher without opening the popover after a drag', () => {
    render(<QQSupportGroup />)

    const button = screen.getByRole('button', { name: 'QQ Support Group' })
    const container = button.parentElement
    expect(container).not.toBeNull()

    fireEvent.pointerDown(button, {
      button: 0,
      clientX: 20,
      clientY: 20,
      pointerId: 1,
    })
    fireEvent.pointerMove(window, {
      clientX: 120,
      clientY: 80,
      pointerId: 1,
    })
    fireEvent.pointerUp(window, { pointerId: 1 })
    fireEvent.click(button)

    expect(container).toHaveStyle({ right: '924px', bottom: '708px' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('renders custom group number and QR code URL from system config', async () => {
    const user = userEvent.setup()
    useSystemConfigStore.getState().setConfig({
      qqSupportGroup: {
        enabled: true,
        groupNumber: '888666222',
        qrCodeUrl: 'https://cdn.example.com/custom-qq-qr.png',
      },
    })

    render(<QQSupportGroup />)

    await user.click(screen.getByRole('button', { name: 'QQ Support Group' }))

    expect(await screen.findByText('888666222')).toBeInTheDocument()
    const qrImage = screen.getByAltText('QQ support group QR code')
    expect(qrImage).toHaveAttribute(
      'src',
      'https://cdn.example.com/custom-qq-qr.png'
    )
  })

  test('hides the floating button when disabled or when both fields are empty', () => {
    useSystemConfigStore.getState().setConfig({
      qqSupportGroup: {
        enabled: false,
        groupNumber: '1104376762',
        qrCodeUrl: '/qq-support-group.png',
      },
    })
    const { rerender } = render(<QQSupportGroup />)
    expect(
      screen.queryByRole('button', { name: 'QQ Support Group' })
    ).not.toBeInTheDocument()

    useSystemConfigStore.getState().setConfig({
      qqSupportGroup: {
        enabled: true,
        groupNumber: '   ',
        qrCodeUrl: '',
      },
    })
    rerender(<QQSupportGroup />)
    expect(
      screen.queryByRole('button', { name: 'QQ Support Group' })
    ).not.toBeInTheDocument()
  })

  test('blocks unsafe QR code URLs while keeping valid group number', async () => {
    const user = userEvent.setup()
    useSystemConfigStore.getState().setConfig({
      qqSupportGroup: {
        enabled: true,
        groupNumber: '123456789',
        qrCodeUrl: 'javascript:alert(1)',
      },
    })

    render(<QQSupportGroup />)
    await user.click(screen.getByRole('button', { name: 'QQ Support Group' }))

    expect(await screen.findByText('123456789')).toBeInTheDocument()
    expect(
      screen.queryByAltText('QQ support group QR code')
    ).not.toBeInTheDocument()

    expect(isSafeQQSupportQRCodeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeQQSupportQRCodeUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(
      false
    )
    expect(isSafeQQSupportQRCodeUrl('/qq-support-group.png')).toBe(true)
    expect(isValidQQSupportQRCodeInput('')).toBe(true)
  })

  test('maps status payload fields into qqSupportGroup config', () => {
    const mapped = mapStatusDataToConfig({
      qq_support_group_enabled: true,
      qq_support_group_number: ' 999000111 ',
      qq_support_group_qr_code: 'https://cdn.example.com/qr.webp',
    })
    expect(mapped.qqSupportGroup).toEqual({
      enabled: true,
      groupNumber: '999000111',
      qrCodeUrl: 'https://cdn.example.com/qr.webp',
    })

    const disabled = mapStatusDataToConfig({
      qq_support_group_enabled: false,
    })
    expect(disabled.qqSupportGroup?.enabled).toBe(false)
  })
})
