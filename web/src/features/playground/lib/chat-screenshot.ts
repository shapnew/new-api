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
function buildScreenshotFilename(): string {
  const timestamp = new Date()
    .toISOString()
    .replaceAll(/[:.]/g, '-')
    .slice(0, 19)
  return `chat-${timestamp}.png`
}

export async function downloadChatScreenshot(
  element: HTMLElement
): Promise<void> {
  const { toPng } = await import('html-to-image')
  const elementBackground = getComputedStyle(element).backgroundColor
  const pageBackground = getComputedStyle(document.body).backgroundColor
  const dataUrl = await toPng(element, {
    backgroundColor:
      elementBackground === 'rgba(0, 0, 0, 0)'
        ? pageBackground
        : elementBackground,
    cacheBust: true,
    height: element.scrollHeight,
    pixelRatio: 2,
    width: element.scrollWidth,
  })
  const anchor = document.createElement('a')
  anchor.download = buildScreenshotFilename()
  anchor.href = dataUrl
  anchor.click()
}
