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

import { fetchTokenKey } from '@/features/keys/api'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'

/**
 * Copy text that contains a real API key. Keys are masked in list responses,
 * so the full key is fetched on demand (the same endpoint the keys page uses)
 * and never kept in state.
 */
export function useCopyWithKey() {
  const { t } = useTranslation()
  const { copyToClipboard } = useCopyToClipboard({ notify: false })
  const [pendingId, setPendingId] = useState<number | null>(null)

  const copy = useCallback(
    async (keyId: number, build: (fullKey: string) => string) => {
      if (pendingId !== null) return false
      setPendingId(keyId)
      try {
        const response = await fetchTokenKey(keyId)
        const key = response.success ? response.data?.key : undefined
        if (!key) {
          handleServerError(response, t('Failed to copy to clipboard'))
          return false
        }
        const copied = await copyToClipboard(build(`sk-${key}`))
        if (copied) {
          toast.success(t('Copied to clipboard'))
        } else {
          toast.error(t('Failed to copy to clipboard'))
        }
        return copied
      } catch (error) {
        handleServerError(error, t('Failed to copy to clipboard'))
        return false
      } finally {
        setPendingId(null)
      }
    },
    [copyToClipboard, pendingId, t]
  )

  return { copy, pendingId }
}
