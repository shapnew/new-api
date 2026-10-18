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

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { GroupOption } from '../types'

/** "vip · VIP group" when the group has a description, else its name. */
function groupText(group: GroupOption): string {
  const name = group.label || group.value
  return group.desc && group.desc !== name ? `${name} · ${group.desc}` : name
}

/**
 * Group picker for the image and video tabs. It edits the same playground
 * group as the chat tab, and the request is billed and routed in it.
 */
export function PanelGroupSelect(props: {
  groups: GroupOption[]
  value: string
  onChange: (group: string) => void
}) {
  const { t } = useTranslation()
  if (props.groups.length === 0) return null
  return (
    <Select
      value={props.value}
      onValueChange={(value) => {
        if (value !== null) props.onChange(value)
      }}
    >
      <SelectTrigger
        className='h-8 w-[160px] text-sm'
        aria-label={t('Group')}
        data-playground-group=''
      >
        <SelectValue placeholder={t('Group')} />
      </SelectTrigger>
      <SelectContent>
        {props.groups.map((group) => (
          <SelectItem key={group.value} value={group.value}>
            {groupText(group)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
