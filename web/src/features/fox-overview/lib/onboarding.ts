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
/**
 * Three-step onboarding (top up → create a key → first call). Completion is
 * derived from real account data, never from clicks in the guide itself.
 */
export interface AccountProgressInput {
  quota: number
  usedQuota: number
  requestCount: number
  keyCount: number
}

export type OnboardingStep = 0 | 1 | 2

export interface OnboardingProgress {
  funded: boolean
  hasKey: boolean
  called: boolean
  done: number
  complete: boolean
  /** First unfinished step, or null once everything is done. */
  current: OnboardingStep | null
}

export function onboardingProgress(
  input: AccountProgressInput
): OnboardingProgress {
  const funded = input.quota > 0 || input.usedQuota > 0
  const hasKey = input.keyCount > 0
  const called = input.requestCount > 0
  const steps = [funded, hasKey, called]
  const done = steps.filter(Boolean).length
  const firstOpen = steps.indexOf(false)
  return {
    funded,
    hasKey,
    called,
    done,
    complete: done === steps.length,
    current: firstOpen === -1 ? null : (firstOpen as OnboardingStep),
  }
}

/**
 * The guide is for people who have never made a call. Anyone who already has
 * (or who dismissed the guide) goes straight to the dashboard.
 */
export function shouldShowOnboarding(
  progress: OnboardingProgress,
  dismissed: boolean
) {
  return !dismissed && !progress.called
}

export const ONBOARDING_DISMISSED_KEY = 'fox_overview_onboarding_dismissed'
