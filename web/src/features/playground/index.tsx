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
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PlaygroundChat } from './components/chat/playground-chat'
import { ImageGenPanel } from './components/image-gen-panel'
import { PlaygroundInput } from './components/input/playground-input'
import type { AttachmentItem } from './components/input/playground-input-tools'
import {
  CATEGORY_TO_MODE,
  ModeSwitcher,
  type PlaygroundMode,
} from './components/mode-switcher'
import { VideoGenPanel } from './components/video-gen-panel'
import {
  useChatHandler,
  usePlaygroundConversation,
  usePlaygroundOptions,
  usePlaygroundState,
} from './hooks'
import { useImageHistory } from './hooks/use-image-history'
import {
  formatPriceBadge,
  modelCategory,
  usePlaygroundPricing,
} from './hooks/use-playground-pricing'
import { appendUserMessagePair } from './lib'
import {
  clearModeHint,
  isChatNativeImageModel,
  isImageGenerationModel,
  isVideoGenerationModel,
  preferredPanelModel,
  readModeHint,
} from './lib/model-mode'
import type { ContentPart } from './types'

function buildAttachmentContent(
  text: string,
  attachments: AttachmentItem[]
): string | ContentPart[] {
  const fileText = attachments
    .filter((attachment) => attachment.type === 'file')
    .map((attachment) => `[${attachment.name}]\n${attachment.text}`)
    .join('\n\n')
  const finalText = fileText ? `${fileText}\n\n${text}` : text
  const images = attachments
    .filter((attachment) => attachment.type === 'image')
    .map((attachment) => ({
      type: 'image_url' as const,
      image_url: { url: attachment.base64 },
    }))

  if (images.length === 0) return finalText
  return [{ type: 'text', text: finalText }, ...images]
}

function buildAttachmentDisplayText(
  text: string,
  attachments: AttachmentItem[]
): string {
  if (text.trim()) return text
  return attachments.map((attachment) => `[${attachment.name}]`).join(' ')
}

export function Playground() {
  const { t } = useTranslation()
  const {
    config,
    parameterEnabled,
    messages,
    isLoadingMessages,
    models,
    groups,
    updateMessages,
    setModels,
    setGroups,
    updateConfig,
    updateParameterEnabled,
    clearMessages,
  } = usePlaygroundState()

  const { byModel, getModelPricingRatio } = usePlaygroundPricing(config.group)
  const imageHistory = useImageHistory()
  const currentModelPricing = useMemo(
    () => byModel[config.model],
    [byModel, config.model]
  )
  // A chat model that can also draw (Banana) keeps the chat tab.
  const autoMode = isChatNativeImageModel(config.model)
    ? 'chat'
    : CATEGORY_TO_MODE[modelCategory(currentModelPricing)]
  const enabledModes = useMemo<PlaygroundMode[]>(
    () => ['chat', 'image', 'video'],
    []
  )
  // "Try it" in the model square picks the tab once (read here, cleared below).
  const [manualMode, setManualMode] = useState<PlaygroundMode | null>(
    readModeHint
  )
  // ...and the model, for that tab only. After that each panel keeps the
  // visitor's own choice, also across tab switches.
  const [triedModel] = useState(() => ({
    mode: readModeHint(),
    model: config.model,
  }))
  useEffect(() => {
    clearModeHint()
  }, [])
  const activeMode = manualMode ?? autoMode
  const [imageSelectedModel, setImageSelectedModel] = useState('')
  const [videoSelectedModel, setVideoSelectedModel] = useState('')
  const [attachments, setAttachments] = useState<AttachmentItem[]>([])

  const { sendChat, stopGeneration, isGenerating } = useChatHandler({
    config,
    parameterEnabled,
    onMessageUpdate: updateMessages,
  })

  const {
    editingMessageKey,
    handleSendMessage,
    handleRegenerateMessage,
    handleEditMessage,
    handleEditOpenChange,
    applyEdit,
    handleDeleteMessage,
  } = usePlaygroundConversation({ messages, updateMessages, sendChat })

  const { isLoadingModels } = usePlaygroundOptions({
    currentGroup: config.group,
    currentModel: config.model,
    setGroups,
    setModels,
    updateConfig,
  })

  const handleClearMessages = () => {
    handleEditOpenChange(false)
    clearMessages()
  }

  const handleSendWithAttachments = (
    text: string,
    nextAttachments: AttachmentItem[] = []
  ) => {
    if (nextAttachments.length === 0) {
      handleSendMessage(text)
      return
    }

    const displayText = buildAttachmentDisplayText(text, nextAttachments)
    const nextMessages = appendUserMessagePair(messages, displayText)
    const requestContent = buildAttachmentContent(text, nextAttachments)
    const requestMessages = nextMessages.map((message, index) => {
      if (index !== nextMessages.length - 2) return message
      return {
        ...message,
        versions: [{ ...message.versions[0], content: requestContent }],
      }
    })
    updateMessages(nextMessages)
    sendChat(requestMessages)
    setAttachments([])
  }

  const imageModels = useMemo(() => {
    const filtered = models.filter((model) =>
      isImageGenerationModel(model.value, byModel[model.value])
    )
    return (filtered.length > 0 ? filtered : models).sort((a, b) =>
      a.value.localeCompare(b.value)
    )
  }, [byModel, models])

  const videoModels = useMemo(() => {
    const filtered = models.filter((model) =>
      isVideoGenerationModel(model.value, byModel[model.value])
    )
    return (filtered.length > 0 ? filtered : models).sort((a, b) =>
      a.value.localeCompare(b.value)
    )
  }, [byModel, models])

  let activeModel = config.model
  if (activeMode === 'image') {
    activeModel = imageSelectedModel
  } else if (activeMode === 'video') {
    activeModel = videoSelectedModel
  }
  const activePricing = byModel[activeModel] ?? currentModelPricing
  const pricingRatio = getModelPricingRatio(activeModel)
  const priceBadge = formatPriceBadge(activePricing, pricingRatio.ratio)
  let discountBadge = ''
  if (pricingRatio.ratio < 1) {
    discountBadge = t('Current rate: {{ratio}}x', {
      ratio: pricingRatio.ratio.toFixed(2),
    })
  } else if (pricingRatio.ratio > 1) {
    discountBadge = `${t('Multiplier')}: ${pricingRatio.ratio.toFixed(2)}x`
  }

  return (
    <div className='relative flex size-full min-h-0 flex-col overflow-hidden'>
      <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
        <div className='border-b px-4 py-2'>
          <ModeSwitcher
            activeMode={activeMode}
            onModeChange={setManualMode}
            enabledModes={enabledModes}
          />
        </div>

        {activeMode === 'chat' && (
          <>
            <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
              <PlaygroundChat
                messages={messages}
                isLoadingMessages={isLoadingMessages}
                onRegenerateMessage={handleRegenerateMessage}
                onEditMessage={handleEditMessage}
                onDeleteMessage={handleDeleteMessage}
                onSelectPrompt={(prompt) => handleSendMessage(prompt)}
                isGenerating={isGenerating}
                editingKey={editingMessageKey}
                onCancelEdit={handleEditOpenChange}
                onSaveEdit={(newContent) => applyEdit(newContent, false)}
                onSaveEditAndSubmit={(newContent) =>
                  applyEdit(newContent, true)
                }
              />
            </div>
            <div className='mx-auto w-full max-w-4xl'>
              <PlaygroundInput
                config={config}
                disabled={isGenerating}
                groups={groups}
                groupValue={config.group}
                isGenerating={isGenerating}
                isModelLoading={isLoadingModels}
                modelValue={config.model}
                models={models}
                onGroupChange={(value) => updateConfig('group', value)}
                onConfigChange={updateConfig}
                onClearMessages={handleClearMessages}
                onModelChange={(value) => updateConfig('model', value)}
                onParameterEnabledChange={updateParameterEnabled}
                onStop={stopGeneration}
                onSubmit={handleSendWithAttachments}
                parameterEnabled={parameterEnabled}
                hasMessages={messages.length > 0}
                attachments={attachments}
                onAttach={(items) =>
                  setAttachments((previous) => [...previous, ...items])
                }
                onRemoveAttachment={(index) =>
                  setAttachments((previous) =>
                    previous.filter((_, i) => i !== index)
                  )
                }
                messages={messages}
                discountBadge={discountBadge}
              />
            </div>
          </>
        )}

        {activeMode === 'image' && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex-1 overflow-y-auto p-4'>
              <div className='mx-auto max-w-4xl'>
                <ImageGenPanel
                  models={imageModels}
                  priceBadge={priceBadge}
                  discountBadge={discountBadge}
                  records={imageHistory.records}
                  onRemoveRecord={imageHistory.removeRecord}
                  preferredModel={preferredPanelModel(
                    imageSelectedModel,
                    triedModel,
                    'image'
                  )}
                  group={config.group}
                  groups={groups}
                  onGroupChange={(value) => updateConfig('group', value)}
                  onModelSelect={setImageSelectedModel}
                />
              </div>
            </div>
          </div>
        )}

        {activeMode === 'video' && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex-1 overflow-y-auto p-4'>
              <div className='mx-auto max-w-4xl'>
                <VideoGenPanel
                  models={videoModels}
                  priceBadge={priceBadge}
                  discountBadge={discountBadge}
                  preferredModel={preferredPanelModel(
                    videoSelectedModel,
                    triedModel,
                    'video'
                  )}
                  group={config.group}
                  groups={groups}
                  onGroupChange={(value) => updateConfig('group', value)}
                  onModelSelect={setVideoSelectedModel}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
