import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useImageGenerationStore } from '../../stores/image-generation-store'
import { ImageGenPanel } from '../image-gen-panel'

const { post, downloadMediaMock } = vi.hoisted(() => ({
  post: vi.fn(),
  downloadMediaMock: vi.fn(),
}))

vi.mock('@/lib/api', () => ({ api: { post } }))
vi.mock('../../lib/media-download', () => ({
  downloadMedia: downloadMediaMock,
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && 'count' in opts) {
        return key.replace('{{count}}', String(opts.count))
      }
      return key
    },
    i18n: { language: 'en', resolvedLanguage: 'en' },
  }),
}))

describe('ImageGenPanel gpt-image-2.6 animated GIF support', () => {
  beforeEach(() => {
    post.mockReset()
    downloadMediaMock.mockReset()
    localStorage.clear()
    sessionStorage.clear()
    useImageGenerationStore.setState({ records: [], tasks: [] })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('sends output_format=gif, frame_count=9, frame_duration_ms=200 when GIF is selected on gpt-image-2.6', async () => {
    const user = userEvent.setup()
    post.mockReturnValue(new Promise(() => {}))

    render(
      <ImageGenPanel
        models={[
          { value: 'gpt-image-2.6', label: 'gpt-image-2.6' },
          { value: 'gpt-image-2.5', label: 'gpt-image-2.5' },
        ]}
        preferredModel='gpt-image-2.6'
        priceBadge=''
        records={[]}
      />
    )

    const outputFormatTrigger = screen.getByLabelText('Output format')
    await user.click(outputFormatTrigger)
    const gifOption = await screen.findByRole('option', {
      name: 'GIF (Animated)',
    })
    await user.click(gifOption)

    const framesInput = (await screen.findByLabelText(
      'Frames'
    )) as HTMLInputElement
    const durationInput = screen.getByLabelText(
      'Frame duration (ms)'
    ) as HTMLInputElement
    expect(framesInput.value).toBe('9')
    expect(durationInput.value).toBe('200')

    const promptBox = screen.getByPlaceholderText(
      'Describe the image you want to generate...'
    )
    await user.type(promptBox, 'a jumping fox')
    await user.click(screen.getByRole('button', { name: 'Generate' }))

    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0][0]).toBe('/pg/images/generations')
    expect(post.mock.calls[0][1]).toMatchObject({
      model: 'gpt-image-2.6',
      prompt: 'a jumping fox',
      output_format: 'gif',
      frame_count: 9,
      frame_duration_ms: 200,
    })
  })

  it('hides GIF controls for models prior to gpt-image-2.6', () => {
    render(
      <ImageGenPanel
        models={[{ value: 'gpt-image-2.5', label: 'gpt-image-2.5' }]}
        preferredModel='gpt-image-2.5'
        priceBadge=''
        records={[]}
      />
    )

    expect(screen.queryByLabelText('Output format')).toBeNull()
    expect(screen.queryByLabelText('Frames')).toBeNull()
  })

  it('renders GIF badge and downloads animated records with .gif extension', async () => {
    const user = userEvent.setup()
    render(
      <ImageGenPanel
        models={[{ value: 'gpt-image-2.6', label: 'gpt-image-2.6' }]}
        preferredModel='gpt-image-2.6'
        priceBadge=''
        records={[
          {
            id: 'rec-gif-1',
            model: 'gpt-image-2.6',
            prompt: 'spinning coin',
            size: '1024x1024',
            quality: 'low',
            n: 1,
            outputFormat: 'gif',
            frameCount: 9,
            frameDurationMs: 200,
            images: [{ url: 'blob:http://localhost/gif1', mimeType: 'image/gif' }],
            timestamp: Date.now(),
            elapsedMs: 3200,
            source: 'panel',
          },
        ]}
      />
    )

    expect(screen.getByText('GIF', { selector: '[data-slot="badge"]' })).toBeTruthy()
    expect(screen.getByText('9 frames')).toBeTruthy()
    expect(screen.getByText('200ms')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Download' }))
    expect(downloadMediaMock).toHaveBeenCalledWith(
      'blob:http://localhost/gif1',
      'gpt-image-2.6_spinning_coin_1.gif'
    )
  })
})
