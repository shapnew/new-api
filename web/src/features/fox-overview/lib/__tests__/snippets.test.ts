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

import { buildSnippet, maskKey, pickExampleModel } from '../snippets'

const input = {
  root: 'https://api.example.com',
  apiKey: 'sk-test-key',
  model: 'claude-sonnet-4-5',
}

describe('buildSnippet', () => {
  it('points OpenAI-style clients at the /v1 base URL', () => {
    const curl = buildSnippet('curl', input)
    expect(curl).toContain('curl https://api.example.com/v1/chat/completions')
    expect(curl).toContain('Authorization: Bearer sk-test-key')
    expect(curl).toContain('"model":"claude-sonnet-4-5"')
    expect(buildSnippet('python', input)).toContain(
      'base_url="https://api.example.com/v1"'
    )
    expect(buildSnippet('node', input)).toContain(
      "baseURL: 'https://api.example.com/v1'"
    )
  })

  it('gives Claude Code the site root without /v1', () => {
    expect(buildSnippet('claude-code', input).split('\n')).toEqual([
      'export ANTHROPIC_BASE_URL=https://api.example.com',
      'export ANTHROPIC_AUTH_TOKEN=sk-test-key',
      'claude',
    ])
  })

  it('numbers the translated Cherry Studio steps', () => {
    expect(
      buildSnippet('cherry', { ...input, cherrySteps: ['first', 'second'] })
    ).toBe('1. first\n2. second')
  })
})

describe('maskKey', () => {
  it('keeps the start and the end of long keys', () => {
    expect(maskKey('sk-abcdefghijklmnopqrstuvwxyz')).toBe('sk-abcd…wxyz')
  })

  it('leaves short values alone', () => {
    expect(maskKey('sk-…')).toBe('sk-…')
  })
})

describe('pickExampleModel', () => {
  it('prefers a Claude Sonnet model, then common chat models', () => {
    expect(pickExampleModel(['gpt-4o-mini', 'claude-sonnet-4-5'])).toBe(
      'claude-sonnet-4-5'
    )
    expect(pickExampleModel(['deepseek-chat', 'gpt-4o-mini'])).toBe(
      'gpt-4o-mini'
    )
    expect(pickExampleModel(['qwen-max', 'deepseek-chat'])).toBe(
      'deepseek-chat'
    )
  })

  it('falls back to the first available model', () => {
    expect(pickExampleModel(['qwen-max'])).toBe('qwen-max')
    expect(pickExampleModel([])).toBe('gpt-4o-mini')
  })
})
