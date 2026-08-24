import { describe, expect, it } from 'vitest'

import type { Message } from '../../types'
import { findChatSearchResults } from '../chat-search'

const messages: Message[] = [
  {
    key: 'first',
    from: 'user',
    versions: [{ id: 'v1', content: 'Explain the video generation contract.' }],
  },
  {
    key: 'second',
    from: 'assistant',
    versions: [{ id: 'v1', content: 'The adapter sends media upstream.' }],
    reasoning: { content: 'Check the media contract first.', duration: 1 },
  },
]

describe('chat search', () => {
  it('finds message content without case sensitivity', () => {
    expect(findChatSearchResults(messages, 'VIDEO')).toEqual([
      expect.objectContaining({ messageKey: 'first' }),
    ])
  })

  it('finds reasoning content and returns a readable snippet', () => {
    const results = findChatSearchResults(messages, 'contract')

    expect(results).toHaveLength(2)
    expect(results[1]).toEqual(
      expect.objectContaining({
        messageKey: 'second',
        snippet: expect.stringContaining('contract'),
      })
    )
  })

  it('does not return results for an empty query', () => {
    expect(findChatSearchResults(messages, '  ')).toEqual([])
  })
})
