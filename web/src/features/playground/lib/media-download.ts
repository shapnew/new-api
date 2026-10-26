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
import { api } from '@/lib/api'

/**
 * True when a link with the download attribute saves the file: data and blob
 * URLs, or an address on this site. Other origins ignore the attribute and
 * navigate to the address instead.
 */
export function canDownloadDirectly(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('blob:')) return true
  try {
    return new URL(url, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

function triggerDownload(href: string, filename: string) {
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = filename
  // Firefox only follows the attribute for a link in the document.
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

function saveBlob(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob)
  triggerDownload(objectUrl, filename)
  // Revoking right away can cancel the save in some browsers.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000)
}

/**
 * Saves an image or video the playground generated. Remote URLs go through
 * /pg/media/download: the gateway fetches the file (with its SSRF protection)
 * and answers with Content-Disposition: attachment, so the browser saves it
 * even though the upstream has no CORS headers. If that fails, the address is
 * opened in a new tab so the visitor can still save it by hand.
 */
export async function downloadMedia(
  url: string,
  filename: string
): Promise<void> {
  if (!url) return
  if (canDownloadDirectly(url)) {
    triggerDownload(url, filename)
    return
  }
  try {
    const response = await api.get<Blob>('/pg/media/download', {
      params: { url },
      responseType: 'blob',
      skipErrorHandler: true,
      disableDuplicate: true,
    })
    saveBlob(response.data, filename)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}
