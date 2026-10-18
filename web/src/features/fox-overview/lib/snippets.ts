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
/** Copy-paste snippets for the first call. Plain strings, no secrets stored. */
export type SnippetTab = 'curl' | 'python' | 'node' | 'cherry' | 'claude-code'

export const SNIPPET_TABS: readonly SnippetTab[] = [
  'curl',
  'python',
  'node',
  'cherry',
  'claude-code',
]

export interface SnippetInput {
  /** Site root without /v1, e.g. https://example.com */
  root: string
  apiKey: string
  model: string
  /** Translated, already-filled steps for the Cherry Studio guide. */
  cherrySteps?: readonly string[]
}

export function buildSnippet(tab: SnippetTab, input: SnippetInput): string {
  const baseUrl = `${input.root}/v1`
  switch (tab) {
    case 'curl':
      return [
        `curl ${baseUrl}/chat/completions \\`,
        `  -H "Authorization: Bearer ${input.apiKey}" \\`,
        '  -H "Content-Type: application/json" \\',
        `  -d '{"model":"${input.model}","messages":[{"role":"user","content":"Hello"}]}'`,
      ].join('\n')
    case 'python':
      return [
        'from openai import OpenAI',
        '',
        `client = OpenAI(base_url="${baseUrl}", api_key="${input.apiKey}")`,
        'resp = client.chat.completions.create(',
        `    model="${input.model}",`,
        '    messages=[{"role": "user", "content": "Hello"}],',
        ')',
        'print(resp.choices[0].message.content)',
      ].join('\n')
    case 'node':
      return [
        "import OpenAI from 'openai'",
        '',
        `const client = new OpenAI({ baseURL: '${baseUrl}', apiKey: '${input.apiKey}' })`,
        'const resp = await client.chat.completions.create({',
        `  model: '${input.model}',`,
        "  messages: [{ role: 'user', content: 'Hello' }],",
        '})',
        'console.log(resp.choices[0].message.content)',
      ].join('\n')
    case 'cherry':
      return (input.cherrySteps ?? [])
        .map((step, index) => `${index + 1}. ${step}`)
        .join('\n')
    case 'claude-code':
      return [
        `export ANTHROPIC_BASE_URL=${input.root}`,
        `export ANTHROPIC_AUTH_TOKEN=${input.apiKey}`,
        'claude',
      ].join('\n')
  }
}

/** Shorten a key for display: sk-abcd…wxyz. */
export function maskKey(key: string) {
  if (key.length <= 14) return key
  return `${key.slice(0, 7)}…${key.slice(-4)}`
}

/** Pick an example model the user can actually call. */
export function pickExampleModel(models: readonly string[]) {
  const preferences = [
    /claude.*sonnet/i,
    /^gpt-4o-mini$/i,
    /^gpt-4\.1-mini$/i,
    /deepseek-chat/i,
    /^gpt/i,
  ]
  for (const pattern of preferences) {
    const match = models.find((model) => pattern.test(model))
    if (match) return match
  }
  return models[0] ?? 'gpt-4o-mini'
}
