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
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { QQSupportGroup } from '../../qq-support-group'

describe('QQSupportGroup dragging', () => {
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
})
