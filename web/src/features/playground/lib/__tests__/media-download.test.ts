import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { canDownloadDirectly, downloadMedia } from '../media-download'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('@/lib/api', () => ({ api: { get } }))

describe('media download', () => {
  beforeEach(() => {
    get.mockReset()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:saved/1') })
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('downloads data, blob, and same-site addresses directly', () => {
    expect(canDownloadDirectly('data:image/png;base64,AAAA')).toBe(true)
    expect(canDownloadDirectly('blob:http://localhost:3000/abc')).toBe(true)
    expect(canDownloadDirectly('/pg/media/download?url=x')).toBe(true)
    expect(
      canDownloadDirectly(`${window.location.origin}/files/image.png`)
    ).toBe(true)
    expect(canDownloadDirectly('https://cdn.example.com/image.png')).toBe(
      false
    )
  })

  it('saves a same-site image without calling the gateway', async () => {
    await downloadMedia('/static/image.png', 'image.png')

    expect(get).not.toHaveBeenCalled()
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
  })

  it('fetches a remote image through the gateway and saves the blob', async () => {
    const blob = new Blob(['png'], { type: 'image/png' })
    get.mockResolvedValue({ data: blob })

    await downloadMedia('https://cdn.example.com/image.png', 'image.png')

    expect(get).toHaveBeenCalledWith('/pg/media/download', {
      params: { url: 'https://cdn.example.com/image.png' },
      responseType: 'blob',
      skipErrorHandler: true,
      disableDuplicate: true,
    })
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob)
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
  })

  it('opens the address in a new tab when the gateway download fails', async () => {
    get.mockRejectedValue(new Error('upstream failed'))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)

    await downloadMedia('https://cdn.example.com/image.png', 'image.png')

    expect(open).toHaveBeenCalledWith(
      'https://cdn.example.com/image.png',
      '_blank',
      'noopener'
    )
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled()
  })
})
