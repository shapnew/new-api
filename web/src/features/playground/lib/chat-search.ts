import type { Message } from '../types'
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
import { getTextContent } from './message/message-utils'

export type ChatSearchResult = {
  messageKey: string
  snippet: string
}

function getSearchableContent(message: Message): string {
  const versionContent = message.versions
    .map((version) => getTextContent(version.content))
    .join('\n')
  return [versionContent, message.reasoning?.content ?? ''].join('\n')
}

function createSnippet(
  content: string,
  queryIndex: number,
  queryLength: number
): string {
  const start = Math.max(0, queryIndex - 36)
  const end = Math.min(content.length, queryIndex + queryLength + 72)
  const prefix = start > 0 ? '...' : ''
  const suffix = end < content.length ? '...' : ''
  return `${prefix}${content.slice(start, end).replaceAll(/\s+/g, ' ')}${suffix}`
}

export function findChatSearchResults(
  messages: Message[],
  query: string
): ChatSearchResult[] {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (!normalizedQuery) return []

  return messages.flatMap((message) => {
    const content = getSearchableContent(message)
    const queryIndex = content.toLocaleLowerCase().indexOf(normalizedQuery)
    if (queryIndex === -1) return []
    return [
      {
        messageKey: message.key,
        snippet: createSnippet(content, queryIndex, normalizedQuery.length),
      },
    ]
  })
}
