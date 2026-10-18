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
import { ChevronDown } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'

import type { ContentPanelVisibility } from '../hooks/use-content-panels'

const SEEN_KEY = 'fox:overview:panels-seen'

interface ScrollHintProps {
  /** The panels below the fold. */
  targetRef: React.RefObject<HTMLElement | null>
  /** The overview's own scroll container. */
  scrollerRef: React.RefObject<HTMLElement | null>
  panels: ContentPanelVisibility
}

function readSeen() {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Private mode: the hint simply shows again next time.
  }
}

/**
 * For new users: a small pill at the bottom saying what is further down
 * (announcements, FAQ, API addresses, uptime). It disappears once those
 * panels come into view and is not shown again after that.
 */
export function ScrollHint(props: ScrollHintProps) {
  const { t, i18n } = useTranslation()
  const shouldReduce = useReducedMotion()
  const [visible, setVisible] = useState(false)

  const names = [
    props.panels.announcements && t('Announcements'),
    props.panels.faq && t('FAQ'),
    props.panels.apiInfo && t('API Info'),
    props.panels.uptime && t('Uptime'),
  ].filter((name): name is string => typeof name === 'string')
  const hasPanels = names.length > 0

  useEffect(() => {
    const target = props.targetRef.current
    if (!hasPanels || !target || readSeen()) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(false)
          markSeen()
          observer.disconnect()
        } else {
          setVisible(true)
        }
      },
      // Seen once the panels reach the upper 60% of the view: a sliver at
      // the bottom edge is easy to miss.
      { root: props.scrollerRef.current, rootMargin: '0px 0px -40% 0px' }
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasPanels, props.targetRef, props.scrollerRef])

  if (!hasPanels) return null

  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const items = new Intl.ListFormat(locale, {
    style: 'long',
    type: 'conjunction',
  }).format(names)

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key='scroll-hint'
          initial={shouldReduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduce ? undefined : { opacity: 0, y: 12 }}
          transition={{ duration: 0.25 }}
          className='pointer-events-none absolute inset-x-0 bottom-6 z-20 flex justify-center px-4 max-md:bottom-20'
        >
          <Button
            onClick={() =>
              props.targetRef.current?.scrollIntoView({
                behavior: shouldReduce ? 'auto' : 'smooth',
                block: 'start',
              })
            }
            className='shadow-fox-soft pointer-events-auto h-auto min-h-10 max-w-full gap-2 rounded-full px-4 py-2 text-[13.5px] max-sm:rounded-2xl max-sm:text-[13px]'
          >
            {/* Phones: wrap onto two even lines (at punctuation, not inside
                words) instead of cutting the list. */}
            <span className='text-center leading-snug text-balance break-keep whitespace-normal sm:truncate'>
              {t('Scroll down to see {{items}}', { items })}
            </span>
            <motion.span
              aria-hidden='true'
              animate={shouldReduce ? undefined : { y: [0, 3, 0] }}
              transition={{
                duration: 1.4,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className='inline-flex'
            >
              <ChevronDown className='size-4' />
            </motion.span>
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
