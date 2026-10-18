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
import { motion, useReducedMotion } from 'motion/react'

export type StampTone = 'olive' | 'kraft' | 'gray' | 'clay' | 'danger'

const TONE_COLOR: Record<StampTone, string> = {
  olive: 'var(--fox-olive)',
  kraft: 'var(--fox-kraft)',
  gray: 'var(--fox-ink-soft)',
  clay: 'var(--fox-clay)',
  danger: 'var(--destructive)',
}

// Rough advance widths in em: CJK and kana are square, Latin is narrower.
const WIDE_CHAR = /[\u2e80-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uffe6]/
const charWidth = (char: string) => (WIDE_CHAR.test(char) ? 1 : 0.62)
const textWidth = (text: string) =>
  [...text].reduce((sum, char) => sum + charWidth(char), 0)

/**
 * Fit the label inside the inner ring (about 64 viewBox units wide): shrink
 * it, and split a long multi-word label over two lines.
 */
function fitLabel(text: string) {
  const single = Math.min(21, 64 / Math.max(1, textWidth(text)))
  if (single >= 12 || !text.includes(' ')) {
    return { first: text, second: '', size: Math.max(9, single) }
  }
  const words = text.split(' ')
  let best = { first: text, second: '', width: Number.POSITIVE_INFINITY }
  for (let index = 1; index < words.length; index++) {
    const first = words.slice(0, index).join(' ')
    const second = words.slice(index).join(' ')
    const width = Math.max(textWidth(first), textWidth(second))
    if (width < best.width) best = { first, second, width }
  }
  return {
    first: best.first,
    second: best.second,
    size: Math.max(9, Math.min(17, 56 / best.width)),
  }
}

/** The site name on the stamp's top arc, cut to the space available. */
function fitCaption(caption: string) {
  let width = 0
  let fitted = ''
  for (const char of caption.toUpperCase()) {
    width += charWidth(char) * 7 + 2
    if (width > 60) break
    fitted += char
  }
  return fitted
}

interface StampProps {
  text: string
  /** Small arc text above the label, usually the site name. */
  caption?: string
  tone: StampTone
  size?: number
  rotate?: number
}

/** A rubber stamp that thumps down when its text changes. */
export function Stamp(props: StampProps) {
  const reduced = useReducedMotion()
  const rotate = props.rotate ?? -14
  const size = props.size ?? 64
  const caption = fitCaption(props.caption ?? '')
  const label = fitLabel(props.text)
  return (
    <motion.svg
      key={props.text}
      viewBox='0 0 100 100'
      width={size}
      height={size}
      initial={
        reduced ? false : { scale: 1.7, opacity: 0, rotate: rotate - 14 }
      }
      animate={{ scale: 1, opacity: 0.88, rotate }}
      transition={{ duration: 0.26, ease: [0.2, 0.9, 0.3, 1] }}
      style={{ color: TONE_COLOR[props.tone] }}
      role='img'
      aria-label={props.text}
    >
      <circle
        cx='50'
        cy='50'
        r='45'
        fill='none'
        stroke='currentColor'
        strokeWidth='3.6'
      />
      <circle
        cx='50'
        cy='50'
        r='37'
        fill='none'
        stroke='currentColor'
        strokeWidth='1.2'
        strokeDasharray='2 2.5'
      />
      <text
        x='50'
        y={label.second ? 52 - label.size * 0.18 : 51 + label.size * 0.35}
        textAnchor='middle'
        fontSize={label.size}
        fontWeight='800'
        fill='currentColor'
        letterSpacing='1'
        fontFamily='var(--font-sans)'
      >
        <tspan x='50'>{label.first}</tspan>
        {label.second && (
          <tspan x='50' dy={label.size * 1.05}>
            {label.second}
          </tspan>
        )}
      </text>
      {caption && (
        <text
          x='50'
          y='30'
          textAnchor='middle'
          fontSize='7'
          fontWeight='700'
          fill='currentColor'
          letterSpacing='2'
          fontFamily='var(--font-sans)'
        >
          {caption}
        </text>
      )}
    </motion.svg>
  )
}
