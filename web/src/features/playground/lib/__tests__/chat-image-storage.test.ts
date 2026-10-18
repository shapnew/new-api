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
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { STORAGE_KEYS } from '../../constants'
import type { Message } from '../../types'
import { CHAT_IMAGE_REF_PREFIX, chatImageId } from '../message/chat-images'
import { saveMessages } from '../storage/storage'

const saveChatImage = vi.fn(async () => {})
vi.mock('../chat-image-db', () => ({
  saveChatImage: (...args: unknown[]) => saveChatImage(...(args as [])),
}))

const big = `data:image/png;base64,${'Q'.repeat(2_000_000)}`

describe('saving chat images', () => {
  beforeEach(() => {
    localStorage.clear()
    saveChatImage.mockClear()
  })

  test('base64 images leave localStorage and go to the image store', () => {
    const messages: Message[] = [
      {
        key: 'u',
        from: 'user',
        versions: [{ id: 'v1', content: 'draw a fox' }],
      },
      {
        key: 'a',
        from: 'assistant',
        status: 'complete',
        versions: [{ id: 'v2', content: `Here you go\n\n![image](${big})` }],
      },
    ]
    saveMessages(messages)

    const stored = localStorage.getItem(STORAGE_KEYS.MESSAGES) ?? ''
    expect(stored.length).toBeLessThan(2_000)
    expect(stored).toContain(`${CHAT_IMAGE_REF_PREFIX}${chatImageId(big)}`)
    expect(saveChatImage).toHaveBeenCalledWith(chatImageId(big), big)
    // the conversation in memory keeps its picture
    expect(messages[1].versions[0].content).toContain(big)
  })

  test('replies without images are stored as before', () => {
    saveMessages([
      {
        key: 'a',
        from: 'assistant',
        status: 'complete',
        versions: [{ id: 'v', content: 'hello' }],
      },
    ])
    expect(localStorage.getItem(STORAGE_KEYS.MESSAGES)).toContain('hello')
    expect(saveChatImage).not.toHaveBeenCalled()
  })
})
