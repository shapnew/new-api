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
import { describe, expect, it } from 'vitest'

import { pickCreatedKey } from '../created-key'

describe('pickCreatedKey', () => {
  const items = [
    { id: 12, name: 'Cherry Studio' },
    { id: 11, name: 'default' },
    { id: 9, name: 'Cherry Studio' },
  ]

  it('takes the one new key with the submitted name', () => {
    expect(pickCreatedKey(items, 'Cherry Studio', 11)).toBe(12)
  })

  it('ignores keys that existed before the create call', () => {
    expect(pickCreatedKey(items, 'default', 11)).toBeNull()
  })

  it('gives up when the match is ambiguous or missing', () => {
    const twice = [
      { id: 14, name: 'x' },
      { id: 13, name: 'x' },
    ]
    expect(pickCreatedKey(twice, 'x', 12)).toBeNull()
    expect(pickCreatedKey(items, 'other', 0)).toBeNull()
  })
})
