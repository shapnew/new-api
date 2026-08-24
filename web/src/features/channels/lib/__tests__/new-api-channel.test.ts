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
  CHANNEL_TYPE_HAPPY_HORSE,
  CHANNEL_TYPE_NEW_API,
  CHANNEL_TYPE_OPTIONS,
  CHANNEL_TYPE_SUB2API,
  MODEL_FETCHABLE_TYPES,
} from '../../constants'
import { CHANNEL_FORM_DEFAULT_VALUES, channelFormSchema } from '../channel-form'
import { getChannelTypeConfig } from '../channel-type-config'
import { getChannelTypeIcon, getKeyPromptForType } from '../channel-utils'

function newAPIForm(baseUrl: string) {
  return {
    ...CHANNEL_FORM_DEFAULT_VALUES,
    name: 'New API upstream',
    type: CHANNEL_TYPE_NEW_API,
    base_url: baseUrl,
    key: 'test-key',
    models: 'gpt-5',
  }
}

describe('New API channel', () => {
  test('matches backend channel type IDs and exposes HappyHorse', () => {
    expect(
      CHANNEL_TYPE_OPTIONS.find((item) => item.value === CHANNEL_TYPE_HAPPY_HORSE)
    ).toEqual({
      value: CHANNEL_TYPE_HAPPY_HORSE,
      label: 'HappyHorse',
    })
    expect(
      CHANNEL_TYPE_OPTIONS.find((item) => item.value === CHANNEL_TYPE_SUB2API)
    ).toEqual({
      value: CHANNEL_TYPE_SUB2API,
      label: 'Sub2API',
    })

    const option = CHANNEL_TYPE_OPTIONS.find(
      (item) => item.value === CHANNEL_TYPE_NEW_API
    )

    expect(option).toEqual({
      value: CHANNEL_TYPE_NEW_API,
      label: 'New API',
    })
    const happyHorseIndex = CHANNEL_TYPE_OPTIONS.findIndex(
      (item) => item.value === CHANNEL_TYPE_HAPPY_HORSE
    )
    const advancedCustomIndex = CHANNEL_TYPE_OPTIONS.findIndex(
      (item) => item.value === 58
    )
    const sub2ApiIndex = CHANNEL_TYPE_OPTIONS.findIndex(
      (item) => item.value === CHANNEL_TYPE_SUB2API
    )
    const newApiIndex = CHANNEL_TYPE_OPTIONS.findIndex(
      (item) => item.value === CHANNEL_TYPE_NEW_API
    )
    expect(happyHorseIndex).toBeLessThan(advancedCustomIndex)
    expect(advancedCustomIndex).toBeLessThan(sub2ApiIndex)
    expect(sub2ApiIndex).toBeLessThan(newApiIndex)
    expect(MODEL_FETCHABLE_TYPES.has(CHANNEL_TYPE_NEW_API)).toBe(true)
    expect(getChannelTypeIcon(CHANNEL_TYPE_NEW_API)).toBe('NewAPI')
    expect(getKeyPromptForType(CHANNEL_TYPE_NEW_API)).toBe(
      'Enter API key for this channel'
    )
    expect(getChannelTypeConfig(CHANNEL_TYPE_NEW_API).icon).toBe('NewAPI')
    expect(getChannelTypeIcon(CHANNEL_TYPE_HAPPY_HORSE)).toBe('OpenAI')
    expect(getChannelTypeConfig(CHANNEL_TYPE_HAPPY_HORSE).name).toBe(
      'HappyHorse'
    )
    expect(MODEL_FETCHABLE_TYPES.has(CHANNEL_TYPE_HAPPY_HORSE)).toBe(false)
  })

  test('requires a non-blank Base URL', () => {
    const blankResult = channelFormSchema.safeParse(newAPIForm('  '))

    expect(blankResult.success).toBe(false)
    if (!blankResult.success) {
      expect(
        blankResult.error.issues.some(
          (issue) =>
            issue.path[0] === 'base_url' &&
            issue.message === 'Base URL is required for this channel type'
        )
      ).toBe(true)
    }

    expect(
      channelFormSchema.safeParse(newAPIForm('https://new-api.example')).success
    ).toBe(true)
  })

  test('keeps Sub2API Base URL validation unchanged', () => {
    const result = channelFormSchema.safeParse({
      ...newAPIForm(''),
      type: CHANNEL_TYPE_SUB2API,
    })

    expect(result.success).toBe(true)
  })
})
