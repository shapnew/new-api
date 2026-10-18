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
import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { CHAT_IMAGE_REF_PREFIX } from '../../../lib/message/chat-images'
import { ChatImageContent } from '../chat-image-content'

const loadChatImage = vi.fn()
vi.mock('../../../lib/chat-image-db', () => ({
  loadChatImage: (id: string) => loadChatImage(id),
}))

const big = `data:image/png;base64,${'A'.repeat(1_000_000)}`

describe('ChatImageContent', () => {
  test('shows an inline base64 image as a picture, never as text', () => {
    const { container } = render(
      <ChatImageContent content={`Here you go\n\n![image](${big})`} final />
    )
    const image = container.querySelector('img[data-chat-image]')
    expect(image?.getAttribute('src')).toBe(big)
    expect(container.textContent).not.toContain('AAAAAAAA')
    expect(container.textContent).toContain('Here you go')
  })

  test('shows a placeholder while the image is still streaming', () => {
    const { container } = render(
      <ChatImageContent
        content='![image](data:image/png;base64,iVBORw0K'
        final={false}
      />
    )
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).not.toContain('iVBORw0K')
    expect(container.textContent).toContain('Receiving image...')
  })

  test('loads a stored image by reference', async () => {
    loadChatImage.mockResolvedValueOnce(
      new Blob(['png'], { type: 'image/png' })
    )
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:stored')
    globalThis.URL.revokeObjectURL = vi.fn()
    render(
      <ChatImageContent
        content={`![image](${CHAT_IMAGE_REF_PREFIX}abc-1)`}
        final
      />
    )
    const image = await screen.findByRole('img')
    expect(image.getAttribute('src')).toBe('blob:stored')
    expect(loadChatImage).toHaveBeenCalledWith('abc-1')
  })

  test('says when a stored image has expired', async () => {
    loadChatImage.mockResolvedValueOnce(null)
    const { container } = render(
      <ChatImageContent
        content={`![image](${CHAT_IMAGE_REF_PREFIX}gone-1)`}
        final
      />
    )
    expect(
      await screen.findByText(
        'Image expired (images in chat are kept for 24 hours)'
      )
    ).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
  })
})
