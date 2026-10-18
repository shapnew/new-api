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
import { useReducedMotion } from 'motion/react'
import { useEffect } from 'react'

import { useTheme } from '@/context/theme-provider'
import {
  apiBaseUrl,
  resolveApiRoot,
} from '@/features/fox-overview/lib/endpoint'
import { useStatus } from '@/hooks/use-status'
import { useAuthStore } from '@/stores/auth-store'

import { AdvantagesSection } from './components/advantages-section'
import { FinalCtaSection } from './components/final-cta-section'
import { HeroSection } from './components/hero-section'
import { LinerNotesSection } from './components/liner-notes-section'
import { ScheduleSection } from './components/schedule-section'
import { TurntableSection } from './components/turntable-section'
import { useHomeCatalog } from './hooks/use-home-catalog'
import { soundEngine } from './lib/sound-engine'

type ApiInfoEntry = { url?: string }

/**
 * FoxAPI landing page: a light field that spells the site name and model
 * families, a walnut turntable whose tracks are the models the site serves,
 * then why this relay (native pass-through, cache, enterprise calls), the
 * price list and the feature notes.
 *
 * Rendered only when the admin has not configured custom home page content.
 */
export function FoxHome() {
  const { status } = useStatus()
  const { resolvedTheme } = useTheme()
  const reduced = Boolean(useReducedMotion())
  const signedIn = useAuthStore((state) => Boolean(state.auth.user))
  const catalog = useHomeCatalog()

  useEffect(() => {
    document.body.setAttribute('data-fox-home', '')
    return () => {
      document.body.removeAttribute('data-fox-home')
      // Leaving the landing page always stops the music.
      soundEngine.disable()
    }
  }, [])

  const siteName = (status?.system_name as string | undefined) || 'New API'
  let startHref: '/dashboard' | '/sign-up' | '/sign-in' = '/sign-in'
  if (signedIn) {
    startHref = '/dashboard'
  } else if (status?.register_enabled !== false) {
    startHref = '/sign-up'
  }

  const apiInfo = Array.isArray(status?.api_info)
    ? (status.api_info as ApiInfoEntry[])
    : []
  const baseUrl = apiBaseUrl(
    resolveApiRoot({
      apiInfoUrl:
        status?.api_info_enabled === false ? undefined : apiInfo[0]?.url,
      serverAddress: status?.server_address as string | undefined,
      origin: window.location.origin,
    })
  )
  const showSchedule = catalog.pricingPublic && catalog.schedule.length > 0

  return (
    <>
      <HeroSection
        siteName={siteName}
        tracks={catalog.tracks}
        startHref={startHref}
        hasSchedule={showSchedule}
        reduced={reduced}
        dark={resolvedTheme === 'dark'}
      />
      <TurntableSection
        tracks={catalog.tracks}
        siteName={siteName}
        reduced={reduced}
      />
      <AdvantagesSection
        siteName={siteName}
        baseUrl={baseUrl}
        reduced={reduced}
      />
      {showSchedule && (
        <ScheduleSection
          rows={catalog.schedule}
          totalModels={catalog.totalModels}
        />
      )}
      <LinerNotesSection
        siteName={siteName}
        showReferral={status?.commission_enabled === true}
      />
      <FinalCtaSection
        siteName={siteName}
        startHref={startHref}
        signedIn={signedIn}
      />
    </>
  )
}
