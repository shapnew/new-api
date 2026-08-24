import { beforeEach, describe, expect, it, vi } from 'vitest'

import { downloadChatScreenshot } from '../chat-screenshot'

const { toPngMock } = vi.hoisted(() => ({
  toPngMock: vi.fn(),
}))

vi.mock('html-to-image', () => ({
  toPng: toPngMock,
}))

describe('chat screenshot', () => {
  beforeEach(() => {
    toPngMock.mockResolvedValue('data:image/png;base64,test')
    document.body.style.backgroundColor = 'rgb(17, 24, 39)'
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('uses the page background when the conversation surface is transparent', async () => {
    const element = document.createElement('div')
    document.body.append(element)

    await downloadChatScreenshot(element)

    expect(toPngMock).toHaveBeenCalledWith(
      element,
      expect.objectContaining({ backgroundColor: 'rgb(17, 24, 39)' })
    )
  })
})
