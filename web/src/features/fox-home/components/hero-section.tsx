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
import { Link } from '@tanstack/react-router'
import { ArrowRight, MousePointerClick } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'

import type { HomeTrack } from '../hooks/use-home-catalog'
import {
  clamp01,
  scrollToSection,
  useElementOffset,
  useScrollFrame,
} from '../lib/scroll'
import { LightField } from './light-field'
import { SoundToggle } from './sound-toggle'
import { SunlightBackdrop } from './sunlight-backdrop'

interface HeroSectionProps {
  siteName: string
  tracks: HomeTrack[]
  startHref: '/dashboard' | '/sign-up' | '/sign-in'
  hasSchedule: boolean
  reduced: boolean
  dark: boolean
}

export function HeroSection(props: HeroSectionProps) {
  const { t, i18n } = useTranslation()
  const section = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const box = useElementOffset(section)
  const [wordIndex, setWordIndex] = useState(0)

  // Keyed by content so the light field only re-samples when the words
  // really change (not when the catalog or status merely re-fetches).
  const wordsKey = [
    props.siteName,
    ...props.tracks.map((track) =>
      track.family.heroWordKey
        ? t(track.family.heroWordKey)
        : track.family.heroWord
    ),
  ].join('\n')
  const words = useMemo(() => wordsKey.split('\n'), [wordsKey])

  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  // Only name families the site really serves (tracks without a model are the
  // fallback shown when pricing is not public). Long lists end in "more models".
  const familyNames = useMemo(() => {
    const served = props.tracks.filter((track) => track.modelName !== null)
    const names = served
      .filter((track) => track.family.id !== 'video')
      .map((track) =>
        track.family.nameKey ? t(track.family.nameKey) : track.family.name
      )
    if (names.length === 0) return ''
    const listed =
      served.length > 4 ? [...names.slice(0, 3), t('more models')] : names
    return new Intl.ListFormat(locale, { type: 'conjunction' }).format(listed)
  }, [props.tracks, t, locale])
  const lead = t('One key,')
  // Full-width CJK punctuation already carries its own spacing.
  const joiner = /[\u3000-\u303f\uff00-\uffef]$/.test(lead) ? '' : ' '

  const progress = useCallback(
    () => clamp01(window.scrollY / (box.current.height * 0.85)),
    [box]
  )

  useScrollFrame((scrollY) => {
    const element = content.current
    if (!element) return
    const p = clamp01(scrollY / (box.current.height * 0.85))
    element.style.opacity = String(Math.max(0, 1 - p * 1.8))
    element.style.transform = `translate3d(0, ${(-p * 80).toFixed(1)}px, 0)`
  })

  return (
    <section
      ref={section}
      id='top'
      className='bg-background relative h-[100svh] min-h-[620px] overflow-hidden'
    >
      <SunlightBackdrop strong />
      <LightField
        className='absolute inset-0'
        words={words}
        onWord={setWordIndex}
        progress={progress}
        reduced={props.reduced}
        dark={props.dark}
      />

      <div
        ref={content}
        className='relative z-10 flex h-full flex-col items-center justify-end px-6 pb-[12vh] text-center will-change-transform'
      >
        <p className='sr-only' aria-live='polite'>
          {t('The light is spelling: {{word}}', {
            word: words[wordIndex] ?? '',
          })}
        </p>
        <h1 className='font-fox-serif text-foreground text-[clamp(2.1rem,4.4vw,4rem)] leading-[1.1] font-semibold tracking-[-0.02em] text-balance'>
          <span className='whitespace-nowrap'>{lead}</span>
          {joiner}
          <span className='whitespace-nowrap'>
            {t('connects every model.')}
          </span>
        </h1>
        <p className='text-muted-foreground mt-4 max-w-[34rem] text-[15px] leading-relaxed text-pretty'>
          {familyNames
            ? t(
                'One address and one key connect you to {{families}}. Pay only for what you use.',
                { families: familyNames }
              )
            : t(
                'One address and one key connect you to mainstream models. Pay only for what you use.'
              )}
        </p>
        <div className='mt-8 flex flex-wrap items-center justify-center gap-3'>
          <Button
            size='lg'
            className='group h-12 rounded-xl px-6 text-[15px]'
            render={<Link to={props.startHref} />}
          >
            {t('Get started')}
            <ArrowRight
              data-icon='inline-end'
              className='transition-transform duration-200 group-hover:translate-x-0.5'
            />
          </Button>
          <Button
            variant='outline'
            size='lg'
            className='h-12 rounded-xl px-6 text-[15px]'
            data-no-burst
            render={props.hasSchedule ? undefined : <Link to='/pricing' />}
            onClick={
              props.hasSchedule ? () => scrollToSection('schedule') : undefined
            }
          >
            {t('View prices')}
          </Button>
          <SoundToggle size='lg' className='h-12 rounded-xl px-5 text-[15px]' />
        </div>
      </div>

      <div className='text-muted-foreground pointer-events-none absolute inset-x-0 bottom-5 z-10 hidden items-end justify-between px-8 text-[12px] tracking-[0.06em] md:flex'>
        <span className='inline-flex items-center gap-2'>
          <MousePointerClick className='size-3.5' aria-hidden='true' />
          {t('Move the mouse to part the light · click to try')}
        </span>
        <Button
          type='button'
          variant='ghost'
          onClick={() => scrollToSection('turntable')}
          className='text-muted-foreground hover:text-foreground pointer-events-auto h-auto flex-col gap-2 px-2 py-1 text-[12px] font-normal tracking-[0.06em] hover:bg-transparent dark:hover:bg-transparent'
        >
          <span>{t('Scroll down to play a record')}</span>
          <span className='bg-foreground/15 relative block h-9 w-px overflow-hidden'>
            <span className='fox-cue bg-fox-clay absolute inset-0' />
          </span>
        </Button>
      </div>
    </section>
  )
}
