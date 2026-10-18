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
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useChatPresets } from '@/features/chat/hooks/use-chat-presets'
import { resolveChatUrl, type ChatPreset } from '@/features/chat/lib/chat-links'
import { sendToFluent } from '@/features/chat/lib/send-to-fluent'
import { updateApiKeyStatus } from '@/features/keys/api'
import { useApiKeys } from '@/features/keys/components/api-keys-provider'
import {
  API_KEY_STATUS,
  ERROR_MESSAGES,
  SUCCESS_MESSAGES,
} from '@/features/keys/constants'
import type { ApiKey } from '@/features/keys/types'
import { encodeChannelConnectionInfo } from '@/lib/channel-connection-info'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'

/** Same lookup as the keys table's row menu: status cache, then this origin. */
function getServerAddress(): string {
  try {
    const raw = localStorage.getItem('status')
    if (raw) {
      const status = JSON.parse(raw)
      if (status.server_address) return status.server_address as string
    }
  } catch {
    /* empty */
  }
  return window.location.origin
}

/**
 * Actions for one key on the ticket view. They mirror the keys table's row
 * menu (features/keys/components/data-table-row-actions.tsx) call for call:
 * same endpoints, same messages, same dialogs. Keep the two in step when
 * merging upstream changes.
 */
export function useKeyActions(apiKey: ApiKey) {
  const { t } = useTranslation()
  const keys = useApiKeys()
  const { chatPresets, serverAddress } = useChatPresets()
  const [toggling, setToggling] = useState(false)
  const keyLoading = Boolean(keys.loadingKeys[apiKey.id])
  const isEnabled = apiKey.status === API_KEY_STATUS.ENABLED

  const toggleStatus = useCallback(async () => {
    const newStatus = isEnabled
      ? API_KEY_STATUS.DISABLED
      : API_KEY_STATUS.ENABLED
    setToggling(true)
    try {
      const result = await updateApiKeyStatus(apiKey.id, newStatus)
      if (result.success) {
        toast.success(
          isEnabled
            ? t(SUCCESS_MESSAGES.API_KEY_DISABLED)
            : t(SUCCESS_MESSAGES.API_KEY_ENABLED)
        )
        keys.triggerRefresh()
      } else {
        handleServerError(result, t(ERROR_MESSAGES.STATUS_UPDATE_FAILED))
      }
    } catch (error) {
      handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
    } finally {
      setToggling(false)
    }
  }, [apiKey.id, isEnabled, keys, t])

  const edit = useCallback(() => {
    keys.setCurrentRow(apiKey)
    keys.setOpen('update')
  }, [apiKey, keys])

  const copyKey = useCallback(async () => {
    const realKey = await keys.resolveRealKey(apiKey.id)
    if (!realKey) return
    const ok = await copyToClipboard(realKey)
    if (ok) toast.success(t('Copied'))
  }, [apiKey.id, keys, t])

  const copyConnectionInfo = useCallback(async () => {
    const realKey = await keys.resolveRealKey(apiKey.id)
    if (!realKey) return
    const ok = await copyToClipboard(
      encodeChannelConnectionInfo(realKey, getServerAddress())
    )
    if (ok) toast.success(t('Copied'))
  }, [apiKey.id, keys, t])

  const openCcSwitch = useCallback(async () => {
    const realKey = await keys.resolveRealKey(apiKey.id)
    if (!realKey) return
    keys.setResolvedKey(realKey)
    keys.setCurrentRow(apiKey)
    keys.setOpen('cc-switch')
  }, [apiKey, keys])

  const openChatPreset = useCallback(
    async (preset: ChatPreset) => {
      const realKey = await keys.resolveRealKey(apiKey.id)
      if (!realKey) return

      if (preset.type === 'fluent') {
        if (sendToFluent(realKey, serverAddress)) {
          toast.success(t('Sent the API key to FluentRead.'))
        } else {
          toast.info(
            t(
              'FluentRead extension not detected. Please ensure it is installed and active.'
            )
          )
        }
        return
      }

      const resolvedUrl = resolveChatUrl({
        template: preset.url,
        apiKey: realKey,
        serverAddress,
      })
      if (!resolvedUrl) {
        toast.error(t('Invalid chat link. Please contact your administrator.'))
        return
      }
      try {
        window.open(resolvedUrl, '_blank', 'noopener')
      } catch {
        window.location.href = resolvedUrl
      }
    },
    [apiKey.id, keys, serverAddress, t]
  )

  const remove = useCallback(() => {
    keys.setCurrentRow(apiKey)
    keys.setOpen('delete')
  }, [apiKey, keys])

  return {
    toggling,
    keyLoading,
    chatPresets,
    toggleStatus,
    edit,
    copyKey,
    copyConnectionInfo,
    openCcSwitch,
    openChatPreset,
    remove,
  }
}
