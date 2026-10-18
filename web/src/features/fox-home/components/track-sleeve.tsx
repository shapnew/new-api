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
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'
import { cn } from '@/lib/utils'

import type { HomeTrack } from '../hooks/use-home-catalog'
import { useTrackName } from '../hooks/use-track-name'
import { TrackLyric } from './track-lyric'

interface TrackSleeveProps {
  tracks: HomeTrack[]
  current: number
  playing: boolean
  reduced: boolean
  siteName: string
  onPlay: (index: number) => void
}

function TrackIcon(props: { track: HomeTrack; size: number }) {
  const provider = resolveModelProvider(
    props.track.modelName ?? props.track.family.name
  )
  return (
    <span
      aria-hidden='true'
      className='inline-flex shrink-0 items-center justify-center'
      style={{ width: props.size, height: props.size }}
    >
      {getLobeIcon(provider?.icon, props.size)}
    </span>
  )
}

/** Desktop sleeve (tracklist + lyric) and a compact sleeve for phones. */
export function TrackSleeve(props: TrackSleeveProps) {
  const { t } = useTranslation()
  const trackName = useTrackName()
  const current = props.tracks[props.current]

  return (
    <>
      <div className='bg-card/95 border-border shadow-fox-soft rounded-[18px] border p-4 lg:hidden'>
        <div
          className='grid gap-1.5'
          style={{
            gridTemplateColumns: `repeat(${props.tracks.length}, minmax(0, 1fr))`,
          }}
        >
          {props.tracks.map((track, index) => (
            <Button
              key={track.family.id}
              type='button'
              variant='outline'
              onClick={() => props.onPlay(index)}
              aria-label={t('Play {{name}}', { name: trackName(track) })}
              aria-current={index === props.current ? 'true' : undefined}
              className={cn(
                'h-11 w-full max-w-11 flex-col justify-self-center gap-0 rounded-xl px-0 text-[10px] font-normal',
                index === props.current
                  ? 'border-fox-clay bg-fox-clay-soft text-fox-clay-ink hover:bg-fox-clay-soft hover:text-fox-clay-ink'
                  : 'text-muted-foreground'
              )}
            >
              <TrackIcon track={track} size={16} />
              <span className='mt-0.5 font-mono'>{track.side}</span>
            </Button>
          ))}
        </div>
        <div className='mt-3 flex items-baseline justify-between gap-3'>
          <span className='text-foreground truncate text-[15px] font-medium'>
            {trackName(current)}
          </span>
          <span className='text-muted-foreground shrink-0 text-[12px]'>
            {t('Soundtrack · {{mood}}', { mood: t(current.family.moodKey) })}
          </span>
        </div>
        <TrackLyric
          text={t(current.family.lyricKey)}
          reduced={props.reduced}
          compact
        />
      </div>

      <div className='bg-card/90 border-border shadow-fox-lift relative hidden rounded-[22px] border p-6 md:p-7 lg:block'>
        <p className='text-muted-foreground truncate font-mono text-[11px] tracking-[0.24em] uppercase'>
          {props.siteName} · {t('Selected tracks')} · 33⅓
        </p>
        <h2 className='font-fox-serif text-foreground mt-2 text-[clamp(1.6rem,2.6vw,2.3rem)] leading-tight font-semibold text-balance'>
          {t('One key plays every model')}
        </h2>
        <ol className='divide-border mt-5 divide-y'>
          {props.tracks.map((track, index) => {
            const active = index === props.current
            return (
              <li key={track.family.id}>
                <Button
                  type='button'
                  variant='ghost'
                  onClick={() => props.onPlay(index)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'grid h-auto w-full grid-cols-[2.2rem_1fr_auto] justify-normal gap-3 rounded-none px-0 py-2.5 text-left font-normal whitespace-normal hover:bg-transparent dark:hover:bg-transparent',
                    active
                      ? 'text-fox-clay-ink hover:text-fox-clay-ink'
                      : 'text-foreground hover:text-fox-clay-ink'
                  )}
                >
                  <span className='text-muted-foreground font-mono text-[12px]'>
                    {track.side}
                  </span>
                  <span className='min-w-0'>
                    <span className='flex items-center gap-2'>
                      <TrackIcon track={track} size={15} />
                      <span className='truncate text-[15px] font-medium'>
                        {trackName(track)}
                      </span>
                    </span>
                    <span className='text-muted-foreground mt-0.5 block text-[12px]'>
                      {t('Soundtrack · {{mood}}', {
                        mood: t(track.family.moodKey),
                      })}
                    </span>
                  </span>
                  <span className='text-muted-foreground flex items-center gap-2 font-mono text-[12px] tabular-nums'>
                    {active && (
                      <span
                        className='fox-eq-bars text-fox-clay'
                        data-on={props.playing}
                        aria-hidden='true'
                      >
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                    {track.modelCount !== null &&
                      t('Models: {{count}}', { count: track.modelCount })}
                  </span>
                </Button>
              </li>
            )
          })}
        </ol>
        <TrackLyric text={t(current.family.lyricKey)} reduced={props.reduced} />
        <p className='text-muted-foreground mt-3 text-[11.5px]'>
          {t('Click a track to hear its soundtrack.')}
        </p>
      </div>
    </>
  )
}
