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
import { useEffect, useRef } from 'react'

import {
  createLightFieldRenderer,
  LIGHT_FIELD_FONT,
  sampleWord,
  seededRandom,
} from '../lib/light-field-gl'
import { soundEngine } from '../lib/sound-engine'

/**
 * 微光聚散 — warm motes drift like dust in afternoon sunlight, gather into
 * words (the site name, then each model family), shimmer while a glint sweeps
 * across, scatter and regather. Scrolling winds every mote into a spinning
 * record groove that hands over to the turntable below.
 *
 * Performance budget: at most 11k points, DPR capped at 1.5, a single draw
 * call, and rendering stops whenever the hero is off-screen or the tab is
 * hidden. Without WebGL the static sunlight backdrop is all that shows.
 */
interface LightFieldProps {
  words: string[]
  /** 0..1, how far the hero has scrolled away (drives the spiral). */
  progress: () => number
  reduced: boolean
  dark: boolean
  onWord?: (index: number) => void
  className?: string
}

type Phase = 'intro' | 'hold' | 'morph'

const easeInOut = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2

function pointBudget(viewportWidth: number) {
  if (viewportWidth >= 1280) return 11000
  if (viewportWidth >= 768) return 8000
  return 4200
}

export function LightField(props: LightFieldProps) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const applyDark = useRef<(dark: boolean) => void>(() => undefined)

  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    applyDark.current(props.dark)
  }, [props.dark])

  useEffect(() => {
    const element = host.current
    const words = props.words
    const reduced = props.reduced
    if (!element || words.length === 0) return

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const count = pointBudget(window.innerWidth)
    const random = seededRandom(20261008)
    const seeds = new Float32Array(count * 4)
    for (let i = 0; i < seeds.length; i++) seeds[i] = random()

    let width = element.clientWidth || window.innerWidth
    let height = element.clientHeight || window.innerHeight
    let targets = words.map((word) =>
      sampleWord(word, width, height, count, random)
    )
    const renderer = createLightFieldRenderer(seeds, targets[0], dpr)
    if (!renderer) return

    const canvas = renderer.canvas
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    element.appendChild(canvas)
    renderer.resize(width, height)

    const from = new Float32Array(targets[0])
    const to = new Float32Array(targets[0])
    const state = {
      word: 0,
      phase: 'intro' as Phase,
      since: performance.now(),
      mouseOn: 0,
      mouseTarget: 0,
      burstStart: -1e9,
      spiral: 0,
    }
    const start = performance.now()
    let disposed = false
    let visible = true
    let frameId = 0

    renderer.setFloat('uMorph', 1)
    renderer.setFloat('uGather', reduced ? 1 : 0)
    renderer.setFloat('uDpr', dpr)
    renderer.setFloat('uBurst', 1)
    renderer.setFloat('uSweep', -9999)
    renderer.setVec2('uRes', width, height)
    renderer.setVec2('uMouse', 9999, 9999)
    renderer.setVec2('uBurstAt', 0, 0)

    const kick = () => {
      if (!frameId && visible && !disposed) {
        frameId = window.requestAnimationFrame(frame)
      }
    }

    const setDark = (dark: boolean) => {
      renderer.setFloat('uDark', dark ? 1 : 0)
      renderer.setAdditive(dark)
      kick()
    }
    applyDark.current = setDark
    setDark(latest.current.dark)

    const resample = () => {
      targets = words.map((word) =>
        sampleWord(word, width, height, count, random)
      )
      to.set(targets[state.word])
      renderer.setTo(to)
      if (state.phase !== 'morph') {
        from.set(targets[state.word])
        renderer.setFrom(from)
      }
      kick()
    }

    // Re-sample once the bundled display fonts have loaded.
    void document.fonts
      ?.load(LIGHT_FIELD_FONT(120), words.join(''))
      .then(() => {
        if (!disposed) resample()
      })
      .catch(() => undefined)

    const toLocal = (event: PointerEvent | MouseEvent) => {
      const rect = element.getBoundingClientRect()
      return [
        event.clientX - rect.left - rect.width / 2,
        -(event.clientY - rect.top - rect.height / 2),
      ] as const
    }
    const onMove = (event: PointerEvent) => {
      if (!visible) return
      state.mouseTarget = 1
      const [x, y] = toLocal(event)
      renderer.setVec2('uMouse', x, y)
      kick()
    }
    const onLeave = () => {
      state.mouseTarget = 0
    }
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (!visible || target.closest('a,button,input,[data-no-burst]')) return
      const [x, y] = toLocal(event)
      renderer.setVec2('uBurstAt', x, y)
      state.burstStart = performance.now()
      soundEngine.burst()
      kick()
    }
    const parent = element.parentElement
    parent?.addEventListener('pointermove', onMove, { passive: true })
    parent?.addEventListener('pointerleave', onLeave)
    parent?.addEventListener('click', onClick)

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      kick()
    })
    intersection.observe(element)
    document.addEventListener('visibilitychange', kick)
    window.addEventListener('scroll', kick, { passive: true })

    let resizeTimer = 0
    const resizeObserver = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        const nextWidth = element.clientWidth
        const nextHeight = element.clientHeight
        if (!nextWidth || !nextHeight) return
        if (
          Math.abs(nextWidth - width) < 2 &&
          Math.abs(nextHeight - height) < 2
        ) {
          return
        }
        width = nextWidth
        height = nextHeight
        renderer.resize(width, height)
        renderer.setVec2('uRes', width, height)
        renderer.setFloat('uMorph', 1)
        if (state.phase === 'morph') state.phase = 'hold'
        resample()
      }, 160)
    })
    resizeObserver.observe(element)

    const advance = (now: number) => {
      from.set(to)
      state.word = (state.word + 1) % words.length
      to.set(targets[state.word])
      renderer.setFrom(from)
      renderer.setTo(to)
      renderer.setFloat('uMorph', 0)
      state.phase = 'morph'
      state.since = now
      latest.current.onWord?.(state.word)
    }

    const animateWords = (now: number, seconds: number) => {
      if (state.phase === 'intro') {
        const progress = Math.min(1, Math.max(0, (seconds - 0.3) / 2.4))
        renderer.setFloat('uGather', easeInOut(progress))
        if (progress >= 1) {
          state.phase = 'hold'
          state.since = now
          latest.current.onWord?.(0)
          soundEngine.sparkle()
        }
      } else if (state.phase === 'hold') {
        if (words.length > 1 && now - state.since > 3400) advance(now)
      } else {
        const progress = Math.min(1, (now - state.since) / 1700)
        renderer.setFloat('uMorph', progress)
        if (progress >= 1) {
          state.phase = 'hold'
          state.since = now
          soundEngine.sparkle()
        }
      }
      const cycle = (seconds % 6.5) / 6.5
      renderer.setFloat(
        'uSweep',
        cycle < 0.45 ? -width / 2 - 300 + (cycle / 0.45) * (width + 600) : -9999
      )
      state.mouseOn += (state.mouseTarget - state.mouseOn) * 0.08
      renderer.setFloat('uMouseOn', state.mouseOn)
      renderer.setFloat(
        'uBurst',
        Math.min(1, Math.max(0, (now - state.burstStart) / 1500))
      )
    }

    function frame(now: number) {
      frameId = 0
      if (disposed || !visible || document.visibilityState !== 'visible') return
      const seconds = (now - start) / 1000
      renderer?.setFloat('uTime', seconds)
      if (!reduced) animateWords(now, seconds)

      const target = Math.min(1, Math.max(0, latest.current.progress()))
      state.spiral += (target - state.spiral) * 0.14
      renderer?.setFloat('uSpiral', state.spiral)
      renderer?.render()
      if (!reduced || Math.abs(state.spiral - target) > 0.001) {
        frameId = window.requestAnimationFrame(frame)
      }
    }
    kick()

    return () => {
      disposed = true
      window.cancelAnimationFrame(frameId)
      window.clearTimeout(resizeTimer)
      intersection.disconnect()
      resizeObserver.disconnect()
      document.removeEventListener('visibilitychange', kick)
      window.removeEventListener('scroll', kick)
      parent?.removeEventListener('pointermove', onMove)
      parent?.removeEventListener('pointerleave', onLeave)
      parent?.removeEventListener('click', onClick)
      applyDark.current = () => undefined
      renderer.dispose()
      canvas.remove()
    }
  }, [props.words, props.reduced])

  return <div ref={host} aria-hidden='true' className={props.className} />
}
