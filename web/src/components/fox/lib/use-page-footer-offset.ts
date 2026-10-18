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
import { useEffect } from 'react'

const FOOTER_SELECTOR = '[data-page-footer]'
const SHELL_SELECTOR = '[data-slot="sidebar-wrapper"]'
export const PAGE_FOOTER_HEIGHT_VAR = '--fox-page-footer-height'

/**
 * Height of the page footer that is currently on screen inside the console
 * shell. During a page transition two pages can be mounted at once, so the
 * last connected footer wins and a page that is leaving never counts.
 */
export function measurePageFooter(shell: Element, leaving?: Element | null) {
  const footers = [
    ...shell.querySelectorAll<HTMLElement>(FOOTER_SELECTOR),
  ].filter((footer) => footer !== leaving && footer.isConnected)
  return footers.at(-1)?.offsetHeight ?? 0
}

/**
 * Publishes the page footer's height (pagination bar) on the console shell
 * as --fox-page-footer-height. AuthenticatedLayout adds it to
 * --floating-bottom-offset, so floating buttons such as the QQ support
 * group sit above the pagination instead of covering it.
 */
export function usePageFooterOffset(footer: HTMLElement | null) {
  useEffect(() => {
    if (!footer) return
    const shell = footer.closest<HTMLElement>(SHELL_SELECTOR)
    if (!shell) return
    const publish = (leaving?: Element | null) => {
      shell.style.setProperty(
        PAGE_FOOTER_HEIGHT_VAR,
        `${measurePageFooter(shell, leaving)}px`
      )
    }
    publish()
    if (typeof ResizeObserver === 'undefined') {
      return () => publish(footer)
    }
    const observer = new ResizeObserver(() => publish())
    observer.observe(footer)
    return () => {
      observer.disconnect()
      publish(footer)
    }
  }, [footer])
}
