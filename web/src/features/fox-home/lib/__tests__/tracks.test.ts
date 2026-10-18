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

import {
  brandTracks,
  familyOf,
  matchFamilies,
  MAX_TRACKS,
  sideLabel,
  type CatalogModel,
} from '../tracks'

const model = (
  model_name: string,
  extra: Partial<CatalogModel> = {}
): CatalogModel => ({
  model_name,
  ...extra,
})

describe('familyOf', () => {
  it('puts video models first, even when they come from Google or OpenAI', () => {
    expect(familyOf(model('veo-3.0-generate-001'))).toBe('video')
    expect(familyOf(model('sora-2'))).toBe('video')
    expect(familyOf(model('kling-v2-master'))).toBe('video')
    expect(
      familyOf(model('custom-model', { output_modalities: ['video'] }))
    ).toBe('video')
  })

  it('recognises the main text families by model name', () => {
    expect(familyOf(model('claude-sonnet-4-5'))).toBe('claude')
    expect(familyOf(model('gpt-4o-mini'))).toBe('gpt')
    expect(familyOf(model('o3-mini'))).toBe('gpt')
    expect(familyOf(model('gemini-2.5-pro'))).toBe('gemini')
    expect(familyOf(model('deepseek-chat'))).toBe('deepseek')
    expect(familyOf(model('qwen-max'))).toBe('qwen')
  })

  it('recognises the other brands', () => {
    expect(familyOf(model('grok-4'))).toBe('grok')
    expect(familyOf(model('kimi-k2-0905-preview'))).toBe('kimi')
    expect(familyOf(model('glm-4.6'))).toBe('glm')
    expect(familyOf(model('zai-org/GLM-4.5'))).toBe('glm')
    expect(familyOf(model('MiniMax-M2'))).toBe('minimax')
    expect(familyOf(model('doubao-seed-1-6-250615'))).toBe('doubao')
  })

  it('does not treat image models with a video keyword as video', () => {
    expect(familyOf(model('aliyun/wan2.7-image-pro'))).not.toBe('video')
    expect(familyOf(model('wan2.2-t2i-flash'))).not.toBe('video')
    expect(familyOf(model('wan2.5-t2v-preview'))).toBe('video')
  })

  it('falls back to the vendor name', () => {
    expect(familyOf(model('dall-e-3', { vendor_name: 'OpenAI' }))).toBe('gpt')
    expect(
      familyOf(model('text-embedding-v3', { vendor_name: 'Alibaba' }))
    ).toBe('qwen')
  })

  it('returns null for models outside the turntable families', () => {
    expect(familyOf(model('llama-3.1-70b'))).toBeNull()
    expect(familyOf(model('photo-model'))).toBeNull()
  })
})

describe('matchFamilies', () => {
  it('keeps the family order and only lists families the site serves', () => {
    const matches = matchFamilies([
      model('qwen-plus'),
      model('claude-haiku-4-5'),
      model('claude-sonnet-4-5'),
      model('llama-3.1-70b'),
    ])
    expect(matches.map((match) => match.family.id)).toEqual(['claude', 'qwen'])
    expect(matches[0].models.map((item) => item.model_name)).toEqual([
      'claude-haiku-4-5',
      'claude-sonnet-4-5',
    ])
  })

  it('features the preferred model of each family', () => {
    const [claude] = matchFamilies([
      model('claude-haiku-4-5'),
      model('claude-sonnet-4-5'),
    ])
    expect(claude.featured.model_name).toBe('claude-sonnet-4-5')
  })

  it('picks the same model whatever order the catalog arrives in', () => {
    const [first] = matchFamilies([model('veo-3'), model('sora-2')])
    const [second] = matchFamilies([model('sora-2'), model('veo-3')])
    expect(first.featured.model_name).toBe('sora-2')
    expect(second.featured.model_name).toBe('sora-2')
  })
})

describe('brandTracks', () => {
  it('lists brands in brand order, never video, and at most eight', () => {
    const tracks = brandTracks([
      model('doubao-seed-1-6'),
      model('qwen-max'),
      model('sora-2'),
      model('aliyun/wan2.7-image-pro', { vendor_name: 'Alibaba' }),
      model('gemini-2.5-pro'),
      model('MiniMax-M2'),
      model('glm-4.6'),
      model('kimi-k2'),
      model('deepseek-chat'),
      model('grok-4'),
      model('gpt-4.1'),
      model('claude-sonnet-4-5'),
    ])
    expect(tracks.map((track) => track.family.id)).toEqual([
      'claude',
      'gpt',
      'gemini',
      'grok',
      'deepseek',
      'qwen',
      'kimi',
      'glm',
    ])
    expect(tracks).toHaveLength(MAX_TRACKS)
    const qwen = tracks.find((track) => track.family.id === 'qwen')
    expect(qwen?.models.map((item) => item.model_name)).toEqual([
      'aliyun/wan2.7-image-pro',
      'qwen-max',
    ])
  })
})

describe('sideLabel', () => {
  it('splits tracks over side A and side B like a record', () => {
    expect(
      Array.from({ length: 6 }, (_, index) => sideLabel(index, 6))
    ).toEqual(['A1', 'A2', 'A3', 'B1', 'B2', 'B3'])
    expect(
      Array.from({ length: 5 }, (_, index) => sideLabel(index, 5))
    ).toEqual(['A1', 'A2', 'A3', 'B1', 'B2'])
    expect(sideLabel(0, 1)).toBe('A1')
  })
})
