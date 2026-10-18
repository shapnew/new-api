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
/**
 * Where clients should send requests. Preference order:
 *   1. the first address an admin published under "API info",
 *   2. the configured server address,
 *   3. the address the visitor is using right now.
 * Returned without a trailing slash and without the `/v1` suffix.
 */
export function resolveApiRoot(sources: {
  apiInfoUrl?: string | null
  serverAddress?: string | null
  origin?: string
}): string {
  const candidates = [sources.apiInfoUrl, sources.serverAddress, sources.origin]
  for (const candidate of candidates) {
    const trimmed = candidate?.trim()
    if (!trimmed) continue
    return trimmed
      .replace(/\/+$/, '')
      .replace(/\/v1\/chat\/completions$/i, '')
      .replace(/\/v1$/i, '')
  }
  return ''
}

/** OpenAI-compatible base URL, e.g. https://example.com/v1 */
export function apiBaseUrl(root: string) {
  return `${root}/v1`
}
