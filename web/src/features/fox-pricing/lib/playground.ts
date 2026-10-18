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
import {
  playgroundModeFor,
  saveModeHint,
} from '@/features/playground/lib/model-mode'
import {
  loadConfig,
  saveConfig,
} from '@/features/playground/lib/storage/storage'
import type { PricingModel } from '@/features/pricing/types'
import { isSidebarModuleEnabled } from '@/lib/nav-modules'

/** The playground is a console module that admins can switch off. */
export function isPlaygroundAvailable(): boolean {
  return isSidebarModuleEnabled('chat', 'playground')
}

/**
 * Preselect a model and its tab (chat, image or video) for the playground.
 * The playground reads both from storage when it mounts, so navigate there
 * right after.
 */
export function preselectPlaygroundModel(model: PricingModel) {
  saveConfig({ ...loadConfig(), model: model.model_name })
  saveModeHint(playgroundModeFor(model.model_name, model) ?? 'chat')
}
