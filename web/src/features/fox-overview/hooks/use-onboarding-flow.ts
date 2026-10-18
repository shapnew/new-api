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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  ONBOARDING_DISMISSED_KEY,
  shouldShowOnboarding,
  type OnboardingProgress,
} from '../lib/onboarding'

function readDismissed() {
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Decides when the guide is visible. When the last step completes while the
 * guide is on screen, it stays for a short celebration and then hands over to
 * the dashboard (the shared layout id makes the card morph).
 */
export function useOnboardingFlow(
  progress: OnboardingProgress,
  ready: boolean
) {
  const { t } = useTranslation()
  const [dismissed, setDismissed] = useState(readDismissed)
  const [celebrating, setCelebrating] = useState(false)
  const wanted = ready && shouldShowOnboarding(progress, dismissed)
  const wasShowing = useRef(false)

  useEffect(() => {
    if (wanted) {
      wasShowing.current = true
      return
    }
    if (!wasShowing.current || !progress.called) return
    wasShowing.current = false
    setCelebrating(true)
    toast.success(t('All three steps are done!'), {
      description: t('This page now becomes your usage dashboard.'),
    })
  }, [wanted, progress.called, t])

  useEffect(() => {
    if (!celebrating) return
    const timer = window.setTimeout(() => setCelebrating(false), 1500)
    return () => window.clearTimeout(timer)
  }, [celebrating])

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1')
    } catch {
      // Storage may be unavailable (private mode); the guide just hides for now.
    }
    wasShowing.current = false
    setDismissed(true)
  }, [])

  return { showOnboarding: wanted || celebrating, dismiss }
}
