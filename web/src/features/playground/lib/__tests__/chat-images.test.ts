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
import { describe, expect, test } from 'vitest'

import {
  CHAT_IMAGE_REF_PREFIX,
  chatImageId,
  extractChatImages,
  hasChatImages,
  shortenChatImagesForSource,
  splitChatImages,
  stripChatImagesForModel,
} from '../message/chat-images'
import { formatMessageForAPI } from '../message/message-utils'

const big = `data:image/png;base64,${'A'.repeat(1_500_000)}==`
const small = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

describe('chat images', () => {
  test('finds inline and stored images, ignores plain text and links', () => {
    expect(hasChatImages(`Here\n\n![image](${big})`)).toBe(true)
    expect(hasChatImages(`![x](${CHAT_IMAGE_REF_PREFIX}abc-1)`)).toBe(true)
    expect(hasChatImages('![a cat](https://example.com/cat.png)')).toBe(false)
    expect(hasChatImages('no images here')).toBe(false)
  })

  test('splits a reply into text and images in order', () => {
    const segments = splitChatImages(
      `Here you go\n\n![first](${big})\n\nand ![](${small}) done`
    )
    expect(segments.map((segment) => segment.kind)).toEqual([
      'text',
      'image',
      'text',
      'image',
      'text',
    ])
    expect(segments[1]).toEqual({ kind: 'image', alt: 'first', src: big })
    expect(segments[3]).toEqual({ kind: 'image', alt: '', src: small })
    expect(segments[4]).toEqual({ kind: 'text', text: ' done' })
  })

  test('an image still streaming in is shown as pending, not as text', () => {
    const segments = splitChatImages(
      `Drawing…\n\n![image](data:image/png;base64,iVBORw0KGgoAAA`
    )
    expect(segments).toEqual([
      { kind: 'text', text: 'Drawing…\n\n' },
      { kind: 'pending-image' },
    ])
  })

  test('https images stay in the text for the markdown renderer', () => {
    expect(splitChatImages('![a](https://example.com/a.png)')).toEqual([
      { kind: 'text', text: '![a](https://example.com/a.png)' },
    ])
  })

  test('ids are stable and differ between images', () => {
    expect(chatImageId(big)).toBe(chatImageId(`${big}`))
    expect(chatImageId(big)).not.toBe(chatImageId(small))
    expect(chatImageId(big)).not.toBe(chatImageId(big.replace(/==$/, 'Bw==')))
    expect(chatImageId(big)).toMatch(/^[a-z0-9]+-[a-z0-9]+$/)
  })

  test('extraction keeps text and replaces each image with a reference', () => {
    const { content, images } = extractChatImages(
      `A ![one](${big}) B ![two](${small}) C ![again](${big})`
    )
    expect(images).toHaveLength(2)
    expect(images[0]).toEqual({ id: chatImageId(big), dataUrl: big })
    expect(content).toBe(
      `A ![one](${CHAT_IMAGE_REF_PREFIX}${chatImageId(big)}) B ![two](${CHAT_IMAGE_REF_PREFIX}${chatImageId(small)}) C ![again](${CHAT_IMAGE_REF_PREFIX}${chatImageId(big)})`
    )
    expect(content.length).toBeLessThan(300)
    expect(extractChatImages(content)).toEqual({ content, images: [] })
  })

  test('the model never receives base64 or references', () => {
    expect(stripChatImagesForModel(`Here\n\n![image](${big})`)).toBe(
      'Here\n\n[image]'
    )
    expect(
      stripChatImagesForModel(`![x](${CHAT_IMAGE_REF_PREFIX}abc-1) more`)
    ).toBe('[image] more')
    expect(stripChatImagesForModel('plain')).toBe('plain')
    const message = formatMessageForAPI({
      key: 'm',
      from: 'assistant',
      versions: [{ id: 'v', content: `Done ![image](${big})` }],
    })
    expect(message).toEqual({ role: 'assistant', content: 'Done [image]' })
  })

  test('attachments in user messages are sent unchanged', () => {
    const parts = [
      { type: 'text' as const, text: 'make it blue' },
      { type: 'image_url' as const, image_url: { url: small } },
    ]
    const message = formatMessageForAPI({
      key: 'u',
      from: 'user',
      versions: [{ id: 'v', content: parts }],
    })
    expect(message.content).toBe(parts)
  })

  test('the raw view shows type and size instead of base64', () => {
    const shown = shortenChatImagesForSource(`![image](${big})`)
    expect(shown).toBe('![image](data:image/png;base64,… 1099 KB)')
  })
})
