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
import { useSyncExternalStore } from 'react'

import { soundEngine, type SoundThemeId } from '../lib/sound-engine'

export interface SoundState {
  enabled: boolean
  theme: SoundThemeId
}

const snapshot = () => `${soundEngine.enabled ? 1 : 0}:${soundEngine.theme}`
const serverSnapshot = () => '0:hero'

/** Subscribe to the page's sound engine (on/off and current theme). */
export function useSound(): SoundState {
  const value = useSyncExternalStore(
    soundEngine.subscribe,
    snapshot,
    serverSnapshot
  )
  const [flag, theme] = value.split(':')
  return { enabled: flag === '1', theme: theme as SoundThemeId }
}
