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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

interface TrackLyricProps {
  text: string
  reduced: boolean
  compact?: boolean
}

/** Types the current track's one-line introduction, like a lyric sheet. */
export function TrackLyric(props: TrackLyricProps) {
  const { t } = useTranslation()
  const [length, setLength] = useState(props.reduced ? props.text.length : 0)

  useEffect(() => {
    if (props.reduced) {
      setLength(props.text.length)
      return
    }
    setLength(0)
    let shown = 0
    const timer = window.setInterval(() => {
      shown++
      setLength(shown)
      if (shown >= props.text.length) window.clearInterval(timer)
    }, 55)
    return () => window.clearInterval(timer)
  }, [props.text, props.reduced])

  return (
    <div
      className={cn(
        'bg-fox-paper rounded-xl',
        props.compact ? 'mt-3 px-3 py-2' : 'mt-4 px-4 py-3'
      )}
    >
      <p className='text-muted-foreground text-[11px] tracking-[0.2em]'>
        {t('Lyrics')}
      </p>
      <p
        aria-live='polite'
        className={cn(
          'font-fox-serif text-foreground mt-1 leading-relaxed',
          props.compact
            ? 'min-h-[2.8em] text-[14px]'
            : 'min-h-[3em] text-[15px]'
        )}
      >
        「{props.text.slice(0, length)}
        <span className='fox-caret bg-fox-clay ml-0.5 inline-block h-[0.95em] w-[2px] translate-y-[2px]' />
        」
      </p>
    </div>
  )
}
