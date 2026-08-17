import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlaygroundChat } from './components/chat/playground-chat'
import { PlaygroundInput } from './components/input/playground-input'
import type { AttachmentItem } from './components/input/playground-input-tools'
import { ModeSwitcher, CATEGORY_TO_MODE } from './components/mode-switcher'
import { ImageGenPanel } from './components/image-gen-panel'
import { VideoGenPanel } from './components/video-gen-panel'
import { usePlaygroundPricing, modelCategory, formatPriceBadge } from './hooks/use-playground-pricing'
import { useImageHistory } from './hooks/use-image-history'
import type { PlaygroundMode } from './components/mode-switcher'
import {
  useChatHandler,
  usePlaygroundConversation,
  usePlaygroundOptions,
  usePlaygroundState,
} from './hooks'

export function Playground() {
  const { t } = useTranslation()
  const {
    config, parameterEnabled, messages, isLoadingMessages,
    models, groups, updateMessages, setModels, setGroups,
    updateConfig, clearMessages,
  } = usePlaygroundState()

  const { byModel, groupRatio } = usePlaygroundPricing(config.group)
  const imageHistory = useImageHistory()

  const currentModelPricing = useMemo(() => byModel[config.model], [byModel, config.model])
  const autoMode = CATEGORY_TO_MODE[modelCategory(currentModelPricing)]

  const enabledModes = useMemo(() => {
    const modes = new Set<PlaygroundMode>(['chat'])
    for (const p of Object.values(byModel)) {
      const c = modelCategory(p)
      if (c === 'image') modes.add('image')
      if (c === 'video') modes.add('video')
    }
    // 始终允许切换到 image/video（即使 pricing 里没有标记，
    // 用户可能知道模型支持生图/生视频，让 API 返回错误而不是禁用按钮）
    modes.add('image')
    modes.add('video')
    return Array.from(modes)
  }, [byModel])

  const [manualMode, setManualMode] = useState<PlaygroundMode | null>(null)
  const activeMode = manualMode ?? autoMode

  const handleModeChange = (mode: PlaygroundMode) => setManualMode(mode)
  const handleModelChange = (value: string) => {
    updateConfig('model', value)
    // 不重置 manualMode——用户在 image/video tab 选模型时不应被踢回 chat
  }

  const { sendChat, stopGeneration, isGenerating } = useChatHandler({
    config, parameterEnabled, onMessageUpdate: updateMessages,
  })

  const {
    editingMessageKey, handleSendMessage, handleRegenerateMessage,
    handleEditMessage, handleEditOpenChange, applyEdit, handleDeleteMessage,
  } = usePlaygroundConversation({ messages, updateMessages, sendChat })

  const handleClearMessages = () => { handleEditOpenChange(false); clearMessages() }

  const { isLoadingModels } = usePlaygroundOptions({
    currentGroup: config.group, currentModel: config.model,
    setGroups, setModels, updateConfig,
  })

  // 覆盖 handleSendMessage 以支持附件
  const wrappedHandleSendMessage = (text: string) => {
    const content = buildContentWithAttachments(text, attachments)
    // 如果有附件，构造一条新消息直接发，走原流程
    // content 已经是 string 或 ContentPart[]，sendChat 接收 messages 数组
    // 需要构造一条带附件的消息
    if (attachments.length > 0) {
      const msgs = [...messages, {
        key: `user-${Date.now()}`,
        from: 'user' as const,
        versions: [{ id: `v-${Date.now()}`, content }],
        status: 'complete' as const,
      }]
      // 清空附件
      clearAttachments()
      // 直接发（绕过 conversation 的 appendUserMessage）
      sendChat(msgs)
    } else {
      clearAttachments()
      handleSendMessage(text)
    }
  }

  const imageModels = useMemo(() =>
    models.filter((m) => {
      const p = byModel[m.value]
      if (!p) return false
      const outs = p.output_modalities ?? []
      const name = m.value.toLowerCase()
      return outs.includes('image') || outs.includes('video') ||
        /image|flux|seedream|dall|kolors|cogview|jimeng|wan.*image/.test(name)
    }).length > 0
      ? models.filter((m) => {
          const p = byModel[m.value]
          if (!p) return false
          const outs = p.output_modalities ?? []
          const name = m.value.toLowerCase()
          return outs.includes('image') || outs.includes('video') ||
            /image|flux|seedream|dall|kolors|cogview|jimeng|wan.*image/.test(name)
        })
      : models,  // 无匹配时退回全量列表（让 API 拒绝）
    [models, byModel])

  const videoModels = useMemo(() =>
    models.filter((m) => {
      const p = byModel[m.value]
      if (!p) return false
      const outs = p.output_modalities ?? []
      const name = m.value.toLowerCase()
      return outs.includes('video') ||
        /video|sora|kling|wan.*video|runway|pika|haiper|luma/.test(name)
    }).length > 0
      ? models.filter((m) => {
          const p = byModel[m.value]
          if (!p) return false
          const outs = p.output_modalities ?? []
          const name = m.value.toLowerCase()
          return outs.includes('video') ||
            /video|sora|kling|wan.*video|runway|pika|haiper|luma/.test(name)
        })
      : models,
    [models, byModel])

  // 当前 tab 对应的选中模型（聊天 tab 用 config.model，图片/视频 tab 用各自面板的 selectedModel）
  const [imageSelectedModel, setImageSelectedModel] = useState('')
  const [videoSelectedModel, setVideoSelectedModel] = useState('')
  const activeModel = activeMode === 'chat' ? config.model
    : activeMode === 'image' ? imageSelectedModel
    : videoSelectedModel
  const activeModelPricing = useMemo(() => activeModel ? byModel[activeModel] : currentModelPricing, [activeModel, byModel, currentModelPricing])
  const priceBadge = activeModelPricing ? formatPriceBadge(activeModelPricing, groupRatio) : ''

  // 附件状态（图片 + 文件）
  const [attachments, setAttachments] = useState<AttachmentItem[]>([])
  const handleAttach = (items: AttachmentItem[]) => setAttachments((prev) => [...prev, ...items])
  const handleRemoveAttachment = (index: number) => setAttachments((prev) => prev.filter((_, i) => i !== index))
  const clearAttachments = () => setAttachments([])

  // 附件处理：图片 → ContentPart image_url，文件 → 拼入 prompt 文本
  const buildContentWithAttachments = (text: string, atts: AttachmentItem[]): string | import('./types').ContentPart[] => {
    const parts: import('./types').ContentPart[] = []
    // 图片附件 → image_url parts
    for (const att of atts) {
      if (att.type === 'image') {
        parts.push({ type: 'image_url', image_url: { url: att.base64 } })
      }
    }
    // 文件附件 → 拼入 prompt 前缀
    const fileTexts: string[] = []
    for (const att of atts) {
      if (att.type === 'file') {
        fileTexts.push(`[${att.name}]\n${att.text}`)
      }
    }
    const finalText = fileTexts.length > 0 ? `${fileTexts.join('\n\n')}\n\n${text}` : text
    if (parts.length > 0) {
      parts.unshift({ type: 'text', text: finalText })
      return parts
    }
    return finalText
  }

  return (
    <div className='relative flex size-full min-h-0 flex-col overflow-hidden'>
      <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
        {/* 顶部栏：模式切换 + 模型选择 + 探测 */}
        <div className='border-b px-4 py-2'>
          <div className='flex items-center gap-3'>
            <ModeSwitcher activeMode={activeMode} onModeChange={handleModeChange} enabledModes={enabledModes} />
            <div className='flex items-center gap-1.5'>
              <select
                className='border-input bg-background text-foreground h-8 rounded-md border px-3 text-sm shadow-sm focus:ring-1 focus:ring-ring focus:outline-none'
                value={config.model}
                onChange={(e) => handleModelChange(e.target.value)}
              >
                <option value=''>{t('Select model')}</option>
                {models.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* Chat tab */}
        {activeMode === 'chat' && (
          <>
            <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
              <PlaygroundChat
                messages={messages}
                isLoadingMessages={isLoadingMessages}
                onRegenerateMessage={handleRegenerateMessage}
                onEditMessage={handleEditMessage}
                onDeleteMessage={handleDeleteMessage}
                onSelectPrompt={handleSendMessage}
                isGenerating={isGenerating}
                editingKey={editingMessageKey}
                onCancelEdit={handleEditOpenChange}
                onSaveEdit={(newContent) => applyEdit(newContent, false)}
                onSaveEditAndSubmit={(newContent) => applyEdit(newContent, true)}
              />
            </div>
            <div className='mx-auto w-full max-w-4xl'>
              <PlaygroundInput
                disabled={isGenerating}
                groups={groups}
                groupValue={config.group}
                isGenerating={isGenerating}
                isModelLoading={isLoadingModels}
                modelValue={config.model}
                models={models}
                onGroupChange={(value) => updateConfig('group', value)}
                onClearMessages={handleClearMessages}
                onModelChange={(value) => handleModelChange(value)}
                onStop={stopGeneration}
                onSubmit={wrappedHandleSendMessage}
                hasMessages={messages.length > 0}
                attachments={attachments}
                onAttach={handleAttach}
                onRemoveAttachment={handleRemoveAttachment}
              />
            </div>
          </>
        )}

        {/* Image tab — 模型从 models 中自动选择第一个 image 模型，用户无需手动选 */}
        {activeMode === 'image' && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex-1 overflow-y-auto p-4'>
              <div className='mx-auto max-w-4xl'>
                <ImageGenPanel
                  models={imageModels}
                  priceBadge={priceBadge}
                  onRecord={imageHistory.addRecord}
                  records={imageHistory.records}
                  onRemoveRecord={imageHistory.removeRecord}
                  onModelSelect={setImageSelectedModel}
                />
              </div>
            </div>
          </div>
        )}

        {/* Video tab — 模型自动选择，用户无需手动选 */}
        {activeMode === 'video' && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex-1 overflow-y-auto p-4'>
              <div className='mx-auto max-w-4xl'>
                <VideoGenPanel
                  models={videoModels}
                  priceBadge={priceBadge}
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
