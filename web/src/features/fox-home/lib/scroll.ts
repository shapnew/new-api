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
import { useEffect, useRef, type RefObject } from 'react'

/**
 * One scroll loop for the whole landing page: a single passive listener
 * schedules one animation frame, and every subscriber reads the same scrollY.
 * Section offsets are measured on resize only, so nothing calls
 * getBoundingClientRect per frame. Native scrolling keeps the page responsive.
 */
type ScrollSubscriber = (scrollY: number, viewportHeight: number) => void

const subscribers = new Set<ScrollSubscriber>()
let queued = false
let listening = false

function flush() {
  queued = false
  const scrollY = window.scrollY
  const viewportHeight = window.innerHeight
  subscribers.forEach((subscriber) => subscriber(scrollY, viewportHeight))
}

function requestScrollFrame() {
  if (queued) return
  queued = true
  window.requestAnimationFrame(flush)
}

function ensureListening() {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('scroll', requestScrollFrame, { passive: true })
  window.addEventListener('resize', requestScrollFrame)
}

export function useScrollFrame(subscriber: ScrollSubscriber) {
  const ref = useRef(subscriber)
  useEffect(() => {
    ref.current = subscriber
  })
  useEffect(() => {
    ensureListening()
    const forward: ScrollSubscriber = (scrollY, viewportHeight) =>
      ref.current(scrollY, viewportHeight)
    subscribers.add(forward)
    requestScrollFrame()
    return () => {
      subscribers.delete(forward)
    }
  }, [])
}

export interface ElementOffset {
  top: number
  height: number
}

/** Cached document offset of an element, re-measured when layout changes. */
export function useElementOffset(element: RefObject<HTMLElement | null>) {
  const box = useRef<ElementOffset>({ top: 0, height: 1 })
  useEffect(() => {
    const measure = () => {
      const node = element.current
      if (!node) return
      const rect = node.getBoundingClientRect()
      box.current = { top: rect.top + window.scrollY, height: rect.height || 1 }
      requestScrollFrame()
    }
    measure()
    const observer = new ResizeObserver(measure)
    if (element.current) observer.observe(element.current)
    observer.observe(document.body)
    window.addEventListener('load', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('load', measure)
    }
  }, [element])
  return box
}

export function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

export function scrollToSection(id: string) {
  const element = document.querySelector<HTMLElement>(`#${id}`)
  if (!element) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({
    top: element.getBoundingClientRect().top + window.scrollY - 72,
    behavior: reduce ? 'auto' : 'smooth',
  })
}
