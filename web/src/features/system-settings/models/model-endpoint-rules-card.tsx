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
import { useEffect, useRef, useState } from 'react'
import * as z from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { SettingsSection } from '../components/settings-section'
import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { useUpdateOption } from '../hooks/use-update-option'

const OPTION_KEY = 'ModelEndpointRules'

const ALLOWED_FORMATS = ['embedding', 'rerank', 'openai_image', 'openai', 'openai_responses', 'claude', 'gemini', 'openai_audio', 'openai_realtime']

const ENDPOINT_ONLY_FORMATS = ['openai', 'openai_responses', 'claude', 'gemini', 'openai_audio', 'openai_realtime']

type FormValues = {
  enabled: boolean
  rules: string
}

const schema = z.object({
  enabled: z.boolean(),
  rules: z.string().superRefine((value, ctx) => {
    const trimmed = value.trim()
    if (!trimmed) return
    try {
      const parsed = JSON.parse(trimmed)
      if (!Array.isArray(parsed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Must be a JSON array of rules',
        })
        return
      }
      for (let i = 0; i < parsed.length; i++) {
        const rule = parsed[i]
        if (!rule.match) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Rule #${i}: "match" is required`,
          })
        }
        if (rule.relay_format && !ALLOWED_FORMATS.includes(rule.relay_format)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Rule #${i}: relay_format must be one of ${ALLOWED_FORMATS.join(', ')}` })
        }
        if (rule.endpoint !== undefined && rule.endpoint !== '' && !String(rule.endpoint).startsWith('/')) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Rule #${i}: endpoint must start with "/"` })
        }
        // endpoint-only 格式：必须配 endpoint，不允许 converter
        if (ENDPOINT_ONLY_FORMATS.includes(rule.relay_format)) {
          if (!rule.endpoint) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Rule #${i}: endpoint-only format "${rule.relay_format}" requires a non-empty endpoint` })
          }
          if (rule.request_converter || rule.response_converter) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Rule #${i}: endpoint-only format "${rule.relay_format}" does not allow converters (only endpoint rewrite is supported)` })
          }
        } else {
          // 可转换格式：endpoint 留空时必须配 converter
          if (rule.endpoint === '' && !rule.request_converter) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Rule #${i}: endpoint is empty, so request_converter must be set` })
          }
        }
      }
    } catch (error: unknown) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: (error instanceof Error ? error.message : null) || 'Invalid JSON',
      })
    }
  }),
})

function parsePayload(raw: string): { enabled: boolean; rules: string } {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return { enabled: false, rules: '[]' }
  try {
    const parsed = JSON.parse(trimmed)
    return {
      enabled: !!parsed.enabled,
      rules: JSON.stringify(parsed.rules ?? [], null, 2),
    }
  } catch {
    return { enabled: false, rules: '[]' }
  }
}

type DebugRuleTrace = {
  index: number
  name: string
  match: string
  match_kind: string
  relay_format: string
  format_match: boolean
  channel_configured: number
  channel_match: boolean
  model_match: boolean
  eligible: boolean
  priority_bucket: string
  notes?: string
}

type DebugConvertResult = {
  request_converter_name: string
  request_converter_found: boolean
  content_aware: boolean
  response_converter_name: string
  response_converter_found: boolean
  endpoint_in_table: string
  endpoint_from_converter: string
  final_endpoint: string
  endpoint_source: string
  sample_body?: string
  converted_body?: string
  convert_error?: string
}

type DebugResult = {
  enabled: boolean
  total_rules: number
  traces: DebugRuleTrace[]
  matched_rule_index: number
  match?: DebugConvertResult
  selection_note: string
}

function Mark({ ok }: { ok: boolean }) {
  return ok ? (
    <span className='text-emerald-600'>✓</span>
  ) : (
    <span className='text-red-500'>✗</span>
  )
}

function DebugPanel() {
  const { t } = useTranslation()
  const [model, setModel] = useState('')
  const [relayFormat, setRelayFormat] = useState('embedding')
  const [channelType, setChannelType] = useState('0')
  const [sampleBody, setSampleBody] = useState('')
  const [result, setResult] = useState<DebugResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const runTest = async () => {
    if (!model.trim()) {
      setError(t('Please enter a model name'))
      return
    }
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const res = await api.post<{
        success: boolean
        message?: string
        data: DebugResult
      }>('/api/option/endpointmap_debug', {
        model: model.trim(),
        relay_format: relayFormat,
        channel_type: Number(channelType) || 0,
        sample_body: sampleBody.trim() || undefined,
      })
      if (res.data.success) {
        setResult(res.data.data)
      } else {
        setError(res.data.message || t('Test failed'))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className='space-y-4 rounded-lg border p-4'>
      <div className='text-sm font-semibold'>
        {t('Rule test tool')}
      </div>
      <p className='text-muted-foreground text-sm'>
        {t(
          'Simulate a lookup by model name and inspect per-rule matching, endpoint decision and request shaping. No upstream request is sent.'
        )}
      </p>
      <div className='grid gap-3 sm:grid-cols-3'>
        <div className='space-y-1'>
          <label className='text-sm'>{t('Model name')}</label>
          <Input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder='text-embedding-v4'
          />
        </div>
        <div className='space-y-1'>
          <label className='text-sm'>{t('Relay format')}</label>
          <select
            className='border-input bg-background h-9 w-full rounded-md border px-3 text-sm'
            value={relayFormat}
            onChange={(e) => setRelayFormat(e.target.value)}
          >
            <optgroup label={t('Convertible')}>
              <option value='embedding'>embedding</option>
              <option value='rerank'>rerank</option>
              <option value='openai_image'>openai_image</option>
            </optgroup>
            <optgroup label={t('Endpoint-only')}>
              <option value='openai'>openai (chat)</option>
              <option value='openai_responses'>openai_responses</option>
              <option value='claude'>claude</option>
              <option value='gemini'>gemini</option>
              <option value='openai_audio'>openai_audio</option>
              <option value='openai_realtime'>openai_realtime</option>
            </optgroup>
          </select>
        </div>
        <div className='space-y-1'>
          <label className='text-sm'>{t('Channel type (0 = any)')}</label>
          <Input
            value={channelType}
            onChange={(e) => setChannelType(e.target.value)}
            placeholder='0'
          />
        </div>
      </div>
      <div className='space-y-1'>
        <label className='text-sm'>
          {t('Sample request body (optional, for shaping preview)')}
        </label>
        <Textarea
          rows={3}
          className='font-mono text-xs'
          value={sampleBody}
          onChange={(e) => setSampleBody(e.target.value)}
          placeholder={'{"model":"text-embedding-v4","input":"hello"}'}
        />
      </div>
      <Button type='button' variant='outline' size='sm' onClick={runTest} disabled={loading}>
        {loading ? t('Testing...') : t('Test match')}
      </Button>
      {error && <div className='text-destructive text-sm'>{error}</div>}

      {result && (
        <div className='space-y-3'>
          <div className='bg-muted rounded-md p-3 text-sm'>
            <div>
              <Mark ok={result.enabled} /> {t('Mapping enabled')} ·{' '}
              {t('{{count}} rules total', { count: result.total_rules })}
            </div>
            <div className='mt-1'>{result.selection_note}</div>
          </div>

          {result.traces.length > 0 && (
            <div className='overflow-x-auto'>
              <table className='w-full text-xs'>
                <thead>
                  <tr className='text-muted-foreground border-b text-left'>
                    <th className='py-1 pr-2'>#</th>
                    <th className='py-1 pr-2'>{t('Rule')}</th>
                    <th className='py-1 pr-2'>{t('Match')}</th>
                    <th className='py-1 pr-2'>{t('Format')}</th>
                    <th className='py-1 pr-2'>{t('Channel')}</th>
                    <th className='py-1 pr-2'>{t('Model')}</th>
                    <th className='py-1 pr-2'>{t('Result')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.traces.map((tr) => (
                    <tr
                      key={tr.index}
                      className={
                        tr.index === result.matched_rule_index
                          ? 'bg-emerald-500/10 border-b'
                          : 'border-b'
                      }
                    >
                      <td className='py-1 pr-2'>{tr.index}</td>
                      <td className='py-1 pr-2'>{tr.name || '-'}</td>
                      <td className='py-1 pr-2 font-mono'>{tr.match}</td>
                      <td className='py-1 pr-2'>
                        <Mark ok={tr.format_match} />
                      </td>
                      <td className='py-1 pr-2'>
                        <Mark ok={tr.channel_match} />
                      </td>
                      <td className='py-1 pr-2'>
                        <Mark ok={tr.model_match} />
                      </td>
                      <td className='py-1 pr-2'>
                        {tr.index === result.matched_rule_index
                          ? `★ ${t('matched')} (${tr.priority_bucket})`
                          : tr.eligible
                            ? `${t('eligible')} (${tr.priority_bucket})`
                            : (tr.notes ?? '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result.match && (
            <div className='space-y-2 rounded-md border p-3 text-sm'>
              <div className='font-semibold'>{t('Matched rule details')}</div>
              <div>
                {t('Endpoint')}: <code className='bg-muted px-1'>{result.match.final_endpoint || t('(default path)')}</code>{' '}
                ({result.match.endpoint_source})
              </div>
              <div>
                {t('Request converter')}: {result.match.request_converter_name || t('none')}{' '}
                <Mark ok={result.match.request_converter_found} />
                {result.match.content_aware ? ` · ${t('content-aware')}` : ''}
              </div>
              <div>
                {t('Response converter')}: {result.match.response_converter_name || t('none')}{' '}
                <Mark ok={result.match.response_converter_found} />
              </div>
              {result.match.converted_body && (
                <div>
                  <div className='text-muted-foreground'>
                    {t('Shaped request body (preview)')}:
                  </div>
                  <pre className='bg-muted mt-1 max-h-56 overflow-auto rounded p-2 font-mono text-xs'>
                    {result.match.converted_body}
                  </pre>
                </div>
              )}
              {result.match.convert_error && (
                <div className='text-destructive'>
                  {result.match.convert_error}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

type ModelEndpointRulesCardProps = {
  defaultValues: string
}

export function ModelEndpointRulesCard({
  defaultValues,
}: ModelEndpointRulesCardProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const parsed = parsePayload(defaultValues)

  const form = useForm<FormValues>({
    mode: 'onChange',
    resolver: zodResolver(schema),
    defaultValues: {
      enabled: parsed.enabled,
      rules: parsed.rules,
    },
  })

  const initialRef = useRef(parsed.rules)
  const initialEnabledRef = useRef(parsed.enabled)

  useEffect(() => {
    const p = parsePayload(defaultValues)
    initialRef.current = p.rules
    initialEnabledRef.current = p.enabled
    form.reset({ enabled: p.enabled, rules: p.rules })
  }, [defaultValues, form])

  const onSubmit = async (values: FormValues) => {
    try {
      const payload = {
        enabled: values.enabled,
        rules: JSON.parse(values.rules),
      }
      await updateOption.mutateAsync({ key: OPTION_KEY, value: JSON.stringify(payload) })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  const example = `[
  {
    "name": "Dashscope multimodal embedding",
    "match": "prefix:qwen3-vl",
    "relay_format": "embedding",
    "endpoint": "",
    "request_converter": "dashscope_multimodal",
    "response_converter": "dashscope_embedding"
  }
]`

  return (
    <SettingsSection title={t('Model Endpoint Mapping')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <FormField
            control={form.control}
            name='enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Enable endpoint mapping')}</FormLabel>
                  <FormDescription>
                    {t(
                      'When enabled, matching models will use the configured endpoint and converters instead of the default path'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          <FormField
            control={form.control}
            name='rules'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Mapping rules (JSON)')}</FormLabel>
                <FormControl>
                  <Textarea
                    rows={14}
                    placeholder='[]'
                    className='font-mono text-sm'
                    {...field}
                    onChange={(e) => field.onChange(e.target.value)}
                  />
                </FormControl>
                <FormDescription>
                  {t(
                    'Match supports: exact "name", "prefix:xxx", "contains:xxx". Convertible formats (embedding, rerank, openai_image) allow converters; endpoint-only formats (openai/claude/gemini/audio/realtime) only allow endpoint rewrite — no byte-level transformation, safe for streaming.'
                  )}
                </FormDescription>
                <div className='text-muted-foreground text-xs'>
                  {t('Example')}:
                  <pre className='mt-1 whitespace-pre-wrap rounded bg-muted p-2 text-xs'>
                    {example}
                  </pre>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsForm>
      </Form>
      <DebugPanel />
    </SettingsSection>
  )
}
