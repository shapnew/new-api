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
import { useEffect, useMemo, useRef } from 'react'

import walnut from '@/assets/fox/walnut.webp'

import {
  ARM,
  bandRingStops,
  percentOf,
  PIVOT,
  RECORD_RADIUS,
  SPINDLE,
  VIEWBOX,
} from '../lib/turntable-geometry'

interface TurntableDeckProps {
  /** Tone-arm angle in degrees. */
  angle: number
  armDown: boolean
  trackCount: number
  labelColor: string
  labelTitle: string
  labelLine: string
  plateText: string
  reduced: boolean
}

const recordBox = {
  left: percentOf(SPINDLE.x - RECORD_RADIUS, VIEWBOX.width),
  top: percentOf(SPINDLE.y - RECORD_RADIUS, VIEWBOX.height),
  width: percentOf(RECORD_RADIUS * 2, VIEWBOX.width),
  height: percentOf(RECORD_RADIUS * 2, VIEWBOX.height),
}

const armPath = `M${PIVOT.x} ${PIVOT.y - 40} L${PIVOT.x} ${PIVOT.y + ARM.dy - 150} Q${PIVOT.x} ${PIVOT.y + ARM.dy - 96} ${PIVOT.x + ARM.dx} ${PIVOT.y + ARM.dy - 64}`

/**
 * A walnut turntable drawn with CSS and SVG. The record spins on the
 * compositor through the Web Animations API; only its playbackRate changes
 * when the arm drops or lifts.
 */
export function TurntableDeck(props: TurntableDeckProps) {
  const record = useRef<HTMLDivElement>(null)
  const spin = useRef<Animation | null>(null)
  const rings = useMemo(
    () => bandRingStops(props.trackCount),
    [props.trackCount]
  )

  useEffect(() => {
    const element = record.current
    if (!element || props.reduced) return
    const animation = element.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: 1800, iterations: Infinity }
    )
    animation.playbackRate = 0.0001
    spin.current = animation
    return () => {
      animation.cancel()
      spin.current = null
    }
  }, [props.reduced])

  useEffect(() => {
    const animation = spin.current
    if (!animation) return
    const from = animation.playbackRate
    const to = props.armDown ? 1 : 0.0001
    const duration = props.armDown ? 1400 : 900
    const start = performance.now()
    let frameId = 0
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      animation.playbackRate =
        from + (to - from) * (1 - Math.pow(1 - progress, 3))
      if (progress < 1) frameId = window.requestAnimationFrame(step)
    }
    frameId = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frameId)
  }, [props.armDown])

  return (
    <div
      className='relative w-full'
      style={{ aspectRatio: `${VIEWBOX.width} / ${VIEWBOX.height}` }}
    >
      {/* walnut plinth */}
      <div
        className='absolute inset-0 rounded-[26px]'
        style={{
          backgroundImage: `linear-gradient(135deg, rgb(255 236 210 / 0.16), transparent 42%, rgb(20 10 4 / 0.22)), url(${walnut})`,
          backgroundSize: 'cover, 380px',
          boxShadow:
            'inset 0 2px 0 rgb(255 240 220 / 0.22), inset 0 -4px 0 rgb(20 10 4 / 0.3), 0 34px 60px -26px rgb(70 40 18 / 0.55), 0 8px 18px rgb(70 40 18 / 0.16)',
        }}
      />
      {/* platter and mat */}
      <div
        className='absolute rounded-full'
        style={{
          left: percentOf(SPINDLE.x - RECORD_RADIUS - 22, VIEWBOX.width),
          top: percentOf(SPINDLE.y - RECORD_RADIUS - 22, VIEWBOX.height),
          width: percentOf((RECORD_RADIUS + 22) * 2, VIEWBOX.width),
          height: percentOf((RECORD_RADIUS + 22) * 2, VIEWBOX.height),
          background:
            'radial-gradient(circle, #2a2623 0 93%, #b9b2a8 93.5% 95%, #6f6a63 96% 100%)',
          boxShadow: '0 12px 24px -10px rgb(20 10 4 / 0.6)',
        }}
      />
      {/* the record (rotates) */}
      <div
        ref={record}
        className='absolute rounded-full will-change-transform'
        style={{
          ...recordBox,
          background: `radial-gradient(circle closest-side, transparent 0 33.6%, #0d0c0b 33.6% 35.2%, transparent 35.2% 100%), radial-gradient(circle closest-side, ${rings}), repeating-radial-gradient(circle, #151311 0 1.25px, #1f1c19 1.25px 2.5px)`,
          boxShadow: '0 0 0 3px #0c0b0a',
        }}
      >
        <div
          className='absolute top-1/2 left-1/2 flex aspect-square w-[33%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full px-[3%] text-center'
          style={{
            background: `radial-gradient(circle, rgb(255 255 255 / 0.12), transparent 70%), ${props.labelColor}`,
            transition: 'background-color 600ms ease',
          }}
        >
          <span className='font-fox-serif max-w-full truncate text-[clamp(11px,1.5vw,19px)] font-semibold tracking-[0.02em] text-[#fff6ea]'>
            {props.labelTitle}
          </span>
          <span className='mt-1 max-w-full truncate font-mono text-[clamp(6px,0.7vw,9px)] tracking-[0.18em] text-[#fff6ea]/80'>
            {props.labelLine}
          </span>
          <span className='mt-0.5 text-[clamp(6px,0.6vw,8px)] tracking-[0.2em] text-[#fff6ea]/60'>
            33⅓ RPM
          </span>
        </div>
      </div>
      {/* fixed light reflection over the spinning grooves */}
      <div
        aria-hidden='true'
        className='pointer-events-none absolute rounded-full'
        style={{
          ...recordBox,
          background:
            'conic-gradient(from 18deg, transparent 0deg, rgb(255 244 228 / 0.15) 26deg, transparent 54deg, transparent 180deg, rgb(255 244 228 / 0.11) 206deg, transparent 234deg), radial-gradient(circle, transparent 60%, rgb(0 0 0 / 0.25) 100%)',
          WebkitMask:
            'radial-gradient(circle, transparent 0 16.8%, #000 17.2%)',
          mask: 'radial-gradient(circle, transparent 0 16.8%, #000 17.2%)',
        }}
      />
      <span
        aria-hidden='true'
        className='absolute rounded-full'
        style={{
          left: percentOf(SPINDLE.x - 9, VIEWBOX.width),
          top: percentOf(SPINDLE.y - 9, VIEWBOX.height),
          width: percentOf(18, VIEWBOX.width),
          height: percentOf(18, VIEWBOX.height),
          background:
            'radial-gradient(circle at 35% 30%, #fff, #b8b2aa 60%, #6c665f)',
        }}
      />
      <svg
        viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`}
        className='pointer-events-none absolute inset-0 size-full'
        aria-hidden='true'
      >
        <defs>
          <radialGradient id='fox-tt-metal' cx='35%' cy='30%'>
            <stop offset='0' stopColor='#fbf7f0' />
            <stop offset='0.55' stopColor='#c9c2b6' />
            <stop offset='1' stopColor='#7d766c' />
          </radialGradient>
          <linearGradient id='fox-tt-brass' x1='0' x2='1'>
            <stop offset='0' stopColor='#8a6a3a' />
            <stop offset='0.45' stopColor='#f1d9a2' />
            <stop offset='1' stopColor='#9c7a44' />
          </linearGradient>
        </defs>
        <circle cx='1000' cy='826' r='16' fill='url(#fox-tt-metal)' />
        <circle cx='1100' cy='880' r='40' fill='url(#fox-tt-metal)' />
        <circle
          cx='1100'
          cy='880'
          r='28'
          fill='none'
          stroke='#7d766c'
          strokeOpacity='0.5'
        />
        <text
          x='1100'
          y='822'
          textAnchor='middle'
          fontSize='20'
          fill='#f3e6d2'
          opacity='0.75'
          fontFamily='ui-monospace, monospace'
        >
          33 · 45
        </text>
        <circle
          cx='990'
          cy='930'
          r='7'
          fill={props.armDown ? '#ff9a5c' : '#5a4636'}
          style={{ transition: 'fill 400ms' }}
        />
        <text
          x='70'
          y='950'
          fontSize='22'
          fill='#f3e6d2'
          opacity='0.6'
          letterSpacing='6'
          fontFamily='var(--font-sans)'
        >
          {props.plateText}
        </text>
        <g
          style={{
            transformOrigin: `${PIVOT.x}px ${PIVOT.y}px`,
            transformBox: 'view-box',
            transform: `rotate(${props.angle}deg)`,
            transition: props.reduced
              ? 'none'
              : 'transform 1.1s cubic-bezier(0.3, 0.9, 0.25, 1)',
          }}
        >
          <g transform='translate(14 16)' opacity='0.28'>
            <path
              d={armPath}
              stroke='#1b1008'
              strokeWidth='16'
              fill='none'
              strokeLinecap='round'
            />
          </g>
          <rect
            x={PIVOT.x - 30}
            y={PIVOT.y - 150}
            width='60'
            height='82'
            rx='14'
            fill='url(#fox-tt-metal)'
          />
          <path
            d={armPath}
            stroke='url(#fox-tt-brass)'
            strokeWidth='13'
            fill='none'
            strokeLinecap='round'
          />
          <g
            transform={`rotate(18 ${PIVOT.x + ARM.dx} ${PIVOT.y + ARM.dy - 30})`}
          >
            <rect
              x={PIVOT.x + ARM.dx - 24}
              y={PIVOT.y + ARM.dy - 82}
              width='48'
              height='74'
              rx='8'
              fill='#2a2420'
            />
            <rect
              x={PIVOT.x + ARM.dx - 18}
              y={PIVOT.y + ARM.dy - 30}
              width='36'
              height='26'
              rx='4'
              fill='#c4613f'
            />
            <path
              d={`M${PIVOT.x + ARM.dx + 24} ${PIVOT.y + ARM.dy - 70} l26 -10`}
              stroke='url(#fox-tt-brass)'
              strokeWidth='6'
              strokeLinecap='round'
            />
          </g>
        </g>
        <circle cx={PIVOT.x} cy={PIVOT.y} r='58' fill='url(#fox-tt-metal)' />
        <circle cx={PIVOT.x} cy={PIVOT.y} r='24' fill='#8a8378' />
      </svg>
    </div>
  )
}
