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
import { Pause, Play } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import type { HomeTrack } from '../hooks/use-home-catalog'
import { useSound } from '../hooks/use-sound'
import { useTrackName } from '../hooks/use-track-name'
import { useElementOffset, useScrollFrame } from '../lib/scroll'
import { soundEngine } from '../lib/sound-engine'
import { REST_ANGLE, trackAngles } from '../lib/turntable-geometry'
import { SunlightBackdrop } from './sunlight-backdrop'
import { TrackSleeve } from './track-sleeve'
import { TurntableDeck } from './turntable-deck'

interface TurntableSectionProps {
  tracks: HomeTrack[]
  siteName: string
  reduced: boolean
}

/**
 * The record player. Scrolling into the section only drops the arm and spins
 * the record up — silently. Music changes ONLY when a visitor clicks a track.
 */
export function TurntableSection(props: TurntableSectionProps) {
  const { t } = useTranslation()
  const trackName = useTrackName()
  const section = useRef<HTMLElement>(null)
  const box = useElementOffset(section)
  const sound = useSound()
  const [current, setCurrent] = useState(0)
  const [armDown, setArmDown] = useState(false)
  const count = props.tracks.length
  const index = Math.min(current, Math.max(0, count - 1))
  const track = props.tracks[index]
  const angles = trackAngles(count)

  useScrollFrame((scrollY, viewportHeight) => {
    if (!armDown && scrollY > box.current.top - viewportHeight * 0.55) {
      setArmDown(true)
    }
  })

  if (!track) return null

  const play = async (next: number) => {
    const target = props.tracks[next]
    if (!target) return
    setArmDown(true)
    setCurrent(next)
    if (!soundEngine.enabled) await soundEngine.enable()
    soundEngine.needleDrop()
    soundEngine.setTheme(target.family.theme)
    soundEngine.setCrackle(true)
  }

  const angle = armDown ? angles[index] : REST_ANGLE
  const label = `${track.side} · ${trackName(track).toUpperCase()}`

  return (
    <section
      ref={section}
      id='turntable'
      className='bg-background relative'
      aria-label={t('Model turntable')}
    >
      <div className='relative flex min-h-[100svh] flex-col overflow-hidden'>
        <SunlightBackdrop />
        <div className='relative z-10 mx-auto grid w-full max-w-[1240px] flex-1 content-center items-center gap-4 px-5 pt-[4.5rem] md:px-8 lg:grid-cols-[1.25fr_1fr] lg:gap-12 lg:pt-20'>
          <div className='relative mx-auto w-full max-w-[min(640px,calc(42svh*1.22))] lg:max-w-[min(640px,calc(62vh*1.22))]'>
            <TurntableDeck
              angle={angle}
              armDown={armDown}
              trackCount={count}
              labelColor={`var(--fox-l-${track.family.id})`}
              labelTitle={props.siteName}
              labelLine={label}
              plateText={`${props.siteName.toUpperCase()} · MODEL ONE`}
              reduced={props.reduced}
            />
          </div>
          <TrackSleeve
            tracks={props.tracks}
            current={index}
            playing={sound.enabled}
            reduced={props.reduced}
            siteName={props.siteName}
            onPlay={(next) => {
              void play(next)
            }}
          />
        </div>

        {/* Narrower than the deck on desktop and padded on phones, so the floating
            support button in the corner never covers the controls. */}
        <div className='relative z-10 mx-auto mb-5 w-[min(1240px,calc(100%-2.5rem))] md:w-[min(1240px,calc(100%-20rem))]'>
          <div className='bg-card/95 border-border shadow-fox-soft flex items-center gap-4 rounded-2xl border px-4 py-3 max-sm:pr-16'>
            <Button
              type='button'
              size='icon-lg'
              onClick={() => {
                void soundEngine.toggle()
              }}
              aria-label={sound.enabled ? t('Pause sound') : t('Play sound')}
              className='size-10 rounded-full'
            >
              {sound.enabled ? (
                <Pause className='size-[17px]' />
              ) : (
                <Play className='size-[17px] translate-x-px' />
              )}
            </Button>
            <div className='min-w-0 flex-1'>
              <div className='flex items-baseline gap-2 text-[14px]'>
                <span className='text-muted-foreground shrink-0'>
                  {sound.enabled ? t('Now playing') : t('Paused')}
                </span>
                <span className='text-foreground truncate font-medium'>
                  {trackName(track)}
                </span>
                <span className='text-muted-foreground hidden shrink-0 sm:inline'>
                  · {t(track.family.moodKey)}
                </span>
              </div>
              <div className='bg-border mt-2 h-[3px] overflow-hidden rounded-full'>
                <div
                  key={`${index}-${sound.enabled}`}
                  className={
                    sound.enabled
                      ? 'fox-progress bg-fox-clay h-full rounded-full'
                      : 'bg-fox-clay h-full origin-left scale-x-[0.04] rounded-full'
                  }
                />
              </div>
            </div>
            <span className='text-muted-foreground hidden font-mono text-[12px] md:inline'>
              {track.side} / {String(count).padStart(2, '0')}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
