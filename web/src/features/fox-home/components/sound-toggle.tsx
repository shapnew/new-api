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
import { Volume2, VolumeX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { useSound } from '../hooks/use-sound'
import { soundEngine } from '../lib/sound-engine'

interface SoundToggleProps {
  size?: 'default' | 'lg'
  className?: string
}

/** Opt-in sound button. Nothing plays until the visitor presses it. */
export function SoundToggle(props: SoundToggleProps) {
  const { t } = useTranslation()
  const sound = useSound()
  // The label names the action, so it is a plain button rather than a toggle.
  const label = sound.enabled ? t('Turn sound off') : t('Turn sound on')

  return (
    <Button
      type='button'
      variant='outline'
      size={props.size ?? 'default'}
      className={props.className}
      data-no-burst
      onClick={() => {
        void soundEngine.toggle()
      }}
    >
      {sound.enabled ? (
        <Volume2 data-icon='inline-start' />
      ) : (
        <VolumeX data-icon='inline-start' />
      )}
      {label}
    </Button>
  )
}
