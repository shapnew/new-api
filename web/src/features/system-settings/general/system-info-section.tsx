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
import { zodResolver } from '@hookform/resolvers/zod'
import { Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import type { Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  DEFAULT_QQ_SUPPORT_GROUP_NUMBER,
  DEFAULT_QQ_SUPPORT_GROUP_QR_CODE,
  MAX_QQ_SUPPORT_GROUP_NUMBER_LENGTH,
  encodeQQSupportQRCodeFile,
  isSafeQQSupportQRCodeUrl,
  isValidQQSupportQRCodeInput,
} from '@/lib/qq-support-group'
import {
  DEFAULT_RECHARGE_STORE_URL,
  MAX_RECHARGE_STORE_TITLE_LENGTH,
  MAX_RECHARGE_STORE_URL_LENGTH,
  isSafeRechargeStoreUrl,
  isValidRechargeStoreUrlInput,
  normalizeRechargeStoreDisplayMode,
} from '@/lib/recharge-store'

import { FormDirtyIndicator } from '../components/form-dirty-indicator'
import { FormNavigationGuard } from '../components/form-navigation-guard'
import {
  SettingsControlChildren,
  SettingsControlGroup,
  SettingsForm,
  SettingsFormGrid,
  SettingsFormGridItem,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useSettingsForm } from '../hooks/use-settings-form'
import { useUpdateOption } from '../hooks/use-update-option'
import { isValidTaskPublicAddress } from './task-public-address'

const _systemInfoSchema = z.object({
  SystemName: z.string().min(1),
  ServerAddress: z.string().optional(),
  TaskPublicAddress: z.string().refine(isValidTaskPublicAddress),
  Logo: z.string().url().optional().or(z.literal('')),
  Footer: z.string().optional(),
  About: z.string().optional(),
  HomePageContent: z.string().optional(),
  general_setting: z.object({
    docs_link: z.string(),
    qq_support_group_enabled: z.boolean(),
    qq_support_group_number: z.string().max(MAX_QQ_SUPPORT_GROUP_NUMBER_LENGTH),
    qq_support_group_qr_code: z.string().refine(isValidQQSupportQRCodeInput),
    recharge_store_enabled: z.boolean(),
    recharge_store_title: z.string().max(MAX_RECHARGE_STORE_TITLE_LENGTH),
    recharge_store_url: z.string().max(MAX_RECHARGE_STORE_URL_LENGTH),
    recharge_store_display_mode: z.enum(['embed', 'external']),
  }),
  legal: z.object({
    user_agreement: z.string().optional(),
    privacy_policy: z.string().optional(),
  }),
})

type SystemInfoFormValues = z.infer<typeof _systemInfoSchema>

type SystemInfoSectionProps = {
  defaultValues: SystemInfoFormValues
}

function normalizeValue(value: unknown): string {
  if (value === undefined || value === null) return ''
  return typeof value === 'string' ? value : String(value)
}

function normalizeBoolean(value: unknown, fallback = true): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase()
    if (lower === 'true') return true
    if (lower === 'false') return false
  }
  return fallback
}

export function SystemInfoSection({ defaultValues }: SystemInfoSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const qrFileInputRef = useRef<HTMLInputElement>(null)
  const [isUploadingQRCode, setIsUploadingQRCode] = useState(false)

  const normalizedDefaults: SystemInfoFormValues = {
    SystemName: normalizeValue(defaultValues.SystemName),
    ServerAddress: normalizeValue(defaultValues.ServerAddress),
    TaskPublicAddress: normalizeValue(defaultValues.TaskPublicAddress),
    Logo: normalizeValue(defaultValues.Logo),
    Footer: normalizeValue(defaultValues.Footer),
    About: normalizeValue(defaultValues.About),
    HomePageContent: normalizeValue(defaultValues.HomePageContent),
    general_setting: {
      docs_link: normalizeValue(defaultValues.general_setting?.docs_link),
      qq_support_group_enabled: normalizeBoolean(
        defaultValues.general_setting?.qq_support_group_enabled,
        true
      ),
      qq_support_group_number: normalizeValue(
        defaultValues.general_setting?.qq_support_group_number
      ),
      qq_support_group_qr_code: normalizeValue(
        defaultValues.general_setting?.qq_support_group_qr_code
      ),
      recharge_store_enabled: normalizeBoolean(
        defaultValues.general_setting?.recharge_store_enabled,
        false
      ),
      recharge_store_title: normalizeValue(
        defaultValues.general_setting?.recharge_store_title
      ),
      recharge_store_url: normalizeValue(
        defaultValues.general_setting?.recharge_store_url
      ),
      recharge_store_display_mode: normalizeRechargeStoreDisplayMode(
        defaultValues.general_setting?.recharge_store_display_mode
      ),
    },
    legal: {
      user_agreement: normalizeValue(defaultValues.legal?.user_agreement),
      privacy_policy: normalizeValue(defaultValues.legal?.privacy_policy),
    },
  }

  const systemInfoSchemaWithI18n = z.object({
    SystemName: z.string().min(1, {
      error: () => t('System name is required'),
    }),
    ServerAddress: z.string().optional(),
    TaskPublicAddress: z.string().refine(isValidTaskPublicAddress, {
      error: () =>
        t(
          'Enter an absolute HTTP(S) URL without credentials, query parameters, or fragments'
        ),
    }),
    Logo: z.string().url().optional().or(z.literal('')),
    Footer: z.string().optional(),
    About: z.string().optional(),
    HomePageContent: z.string().optional(),
    general_setting: z.object({
      docs_link: z.string(),
      qq_support_group_enabled: z.boolean(),
      qq_support_group_number: z
        .string()
        .max(MAX_QQ_SUPPORT_GROUP_NUMBER_LENGTH, {
          error: () => t('QQ group number is too long'),
        }),
      qq_support_group_qr_code: z
        .string()
        .refine(isValidQQSupportQRCodeInput, {
          error: () =>
            t(
              'Enter a valid HTTP(S) URL, site path (e.g. /qq-support-group.png), or upload a PNG/JPEG/WebP/GIF image'
            ),
        }),
      recharge_store_enabled: z.boolean(),
      recharge_store_title: z
        .string()
        .max(MAX_RECHARGE_STORE_TITLE_LENGTH, {
          error: () => t('Recharge store tab title is too long'),
        }),
      recharge_store_url: z.string().max(MAX_RECHARGE_STORE_URL_LENGTH, {
        error: () => t('Recharge store URL is too long'),
      }),
      recharge_store_display_mode: z.enum(['embed', 'external']),
    }),
    legal: z.object({
      user_agreement: z.string().optional(),
      privacy_policy: z.string().optional(),
    }),
  }).superRefine((value, ctx) => {
    const enabled = value.general_setting.recharge_store_enabled
    const rawUrl = value.general_setting.recharge_store_url
    const valid = enabled
      ? isSafeRechargeStoreUrl(rawUrl)
      : isValidRechargeStoreUrlInput(rawUrl)
    if (!valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['general_setting', 'recharge_store_url'],
        message: t(
          'Enter a valid HTTP(S) recharge store URL without credentials'
        ),
      })
    }
  })

  const { form, handleSubmit, handleReset, isDirty, isSubmitting } =
    useSettingsForm<SystemInfoFormValues>({
      resolver: zodResolver(systemInfoSchemaWithI18n) as Resolver<
        SystemInfoFormValues,
        unknown,
        SystemInfoFormValues
      >,
      defaultValues: normalizedDefaults,
      onSubmit: async (_data, changedFields) => {
        for (const [key, value] of Object.entries(changedFields)) {
          if (typeof value === 'boolean') {
            await updateOption.mutateAsync({ key, value })
            continue
          }
          let v = normalizeValue(value)
          if (key === 'ServerAddress' || key === 'TaskPublicAddress') {
            v = v.replace(/\/+$/, '')
          } else if (
            key === 'general_setting.qq_support_group_number' ||
            key === 'general_setting.qq_support_group_qr_code' ||
            key === 'general_setting.recharge_store_title' ||
            key === 'general_setting.recharge_store_url'
          ) {
            v = v.trim()
          }
          await updateOption.mutateAsync({
            key,
            value: v,
          })
        }
      },
    })

  const handleQRCodeUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setIsUploadingQRCode(true)
    try {
      const dataUrl = await encodeQQSupportQRCodeFile(file)
      form.setValue('general_setting.qq_support_group_qr_code', dataUrl, {
        shouldDirty: true,
        shouldValidate: true,
      })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to process QR code image'
      toast.error(t(message))
    } finally {
      setIsUploadingQRCode(false)
    }
  }

  return (
    <>
      <FormNavigationGuard when={isDirty} />

      <SettingsSection title={t('System Information')}>
        <Form {...form}>
          <SettingsForm onSubmit={handleSubmit}>
            <SettingsPageFormActions
              onSave={handleSubmit}
              onReset={handleReset}
              isSaving={isSubmitting || updateOption.isPending}
              isResetDisabled={!isDirty}
            />
            <FormDirtyIndicator isDirty={isDirty} />
            <SettingsFormGrid>
              <FormField
                control={form.control}
                name='SystemName'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('System Name')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('New API')} {...field} />
                    </FormControl>
                    <FormDescription>
                      {t('The name displayed across the application')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='ServerAddress'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Server Address')}</FormLabel>
                    <FormControl>
                      <Input placeholder='https://yourdomain.com' {...field} />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'The public URL of your server, used for OAuth callbacks, webhooks, and other external integrations'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='TaskPublicAddress'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Async Task Public Address')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder='https://media.example.com/tasks'
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Public base URL for async task media. Supports a dedicated media domain, port, or Nginx path prefix; falls back to Server Address when empty.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='Logo'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Logo URL')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('https://example.com/logo.png')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('URL to your logo image (optional)')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='general_setting.docs_link'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Documentation Link')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('https://docs.example.com')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('Link to your documentation site')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <SettingsControlGroup>
                <FormField
                  control={form.control}
                  name='general_setting.qq_support_group_enabled'
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>{t('Show QQ Support Group')}</FormLabel>
                        <FormDescription>
                          {t(
                            'Display the floating QQ support group button on public and console pages'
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

                <SettingsControlChildren className='space-y-4'>
                  <SettingsFormGrid>
                    <FormField
                      control={form.control}
                      name='general_setting.qq_support_group_number'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('QQ Group Number')}</FormLabel>
                          <FormControl>
                            <Input
                              placeholder={DEFAULT_QQ_SUPPORT_GROUP_NUMBER}
                              {...field}
                            />
                          </FormControl>
                          <FormDescription>
                            {t(
                              'Displayed in the QQ support card with one-click copy; leave empty to hide'
                            )}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name='general_setting.qq_support_group_qr_code'
                      render={({ field }) => {
                        const previewSrc = isSafeQQSupportQRCodeUrl(field.value)
                          ? field.value.trim()
                          : ''
                        return (
                          <FormItem>
                            <FormLabel>{t('QQ Support Group QR Code')}</FormLabel>
                            <div className='flex flex-wrap items-center gap-2'>
                              <FormControl>
                                <Input
                                  className='min-w-0 flex-1'
                                  placeholder={DEFAULT_QQ_SUPPORT_GROUP_QR_CODE}
                                  {...field}
                                />
                              </FormControl>
                              <input
                                ref={qrFileInputRef}
                                type='file'
                                accept='image/png,image/jpeg,image/webp,image/gif'
                                className='hidden'
                                onChange={handleQRCodeUpload}
                              />
                              <Button
                                type='button'
                                variant='outline'
                                size='sm'
                                disabled={isUploadingQRCode}
                                onClick={() => qrFileInputRef.current?.click()}
                              >
                                <Upload className='size-3.5' aria-hidden='true' />
                                {t('Upload image')}
                              </Button>
                              {field.value && (
                                <Button
                                  type='button'
                                  variant='ghost'
                                  size='sm'
                                  onClick={() => field.onChange('')}
                                >
                                  {t('Clear')}
                                </Button>
                              )}
                            </div>
                            <FormDescription>
                              {t(
                                'Supports an image URL, a site path (e.g. /qq-support-group.png), or uploading a local QR code image'
                              )}
                            </FormDescription>
                            {previewSrc && (
                              <div className='pt-1'>
                                <img
                                  src={previewSrc}
                                  alt={t('QQ support group QR code')}
                                  width={112}
                                  height={112}
                                  className='border-border/60 size-28 rounded-md border bg-white object-contain p-1'
                                />
                              </div>
                            )}
                            <FormMessage />
                          </FormItem>
                        )
                      }}
                    />
                  </SettingsFormGrid>
                </SettingsControlChildren>
              </SettingsControlGroup>

              <SettingsControlGroup>
                <FormField
                  control={form.control}
                  name='general_setting.recharge_store_enabled'
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>
                          {t('Show Membership Recharge Tab')}
                        </FormLabel>
                        <FormDescription>
                          {t(
                            'Display a customizable recharge webpage tab next to Wallet in the sidebar'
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

                <SettingsControlChildren className='space-y-4'>
                  <SettingsFormGrid>
                    <FormField
                      control={form.control}
                      name='general_setting.recharge_store_title'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Tab Title')}</FormLabel>
                          <FormControl>
                            <Input
                              placeholder={t('Membership Recharge')}
                              {...field}
                            />
                          </FormControl>
                          <FormDescription>
                            {t(
                              'Custom label shown in the sidebar; leave empty to use the default localized name'
                            )}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name='general_setting.recharge_store_display_mode'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Open Mode')}</FormLabel>
                          <Select
                            items={[
                              {
                                value: 'embed',
                                label: t('Embed in page (iframe)'),
                              },
                              {
                                value: 'external',
                                label: t('Open in new tab'),
                              },
                            ]}
                            value={field.value}
                            onValueChange={field.onChange}
                          >
                            <FormControl>
                              <SelectTrigger className='w-full'>
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent alignItemWithTrigger={false}>
                              <SelectGroup>
                                <SelectItem value='embed'>
                                  {t('Embed in page (iframe)')}
                                </SelectItem>
                                <SelectItem value='external'>
                                  {t('Open in new tab')}
                                </SelectItem>
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                          <FormDescription>
                            {t(
                              'If the target site blocks iframe embedding (X-Frame-Options / CSP), choose Open in new tab'
                            )}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <SettingsFormGridItem span='full'>
                      <FormField
                        control={form.control}
                        name='general_setting.recharge_store_url'
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Recharge Webpage URL')}</FormLabel>
                            <FormControl>
                              <Input
                                placeholder={DEFAULT_RECHARGE_STORE_URL}
                                {...field}
                              />
                            </FormControl>
                            <FormDescription>
                              {t(
                                'Full HTTP(S) URL of your membership recharge store or custom sub-site domain'
                              )}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </SettingsFormGridItem>
                  </SettingsFormGrid>
                </SettingsControlChildren>
              </SettingsControlGroup>

              <FormField
                control={form.control}
                name='Footer'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Footer')}</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder={t(
                          '© 2025 Your Company. All rights reserved.'
                        )}
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('Footer text displayed at the bottom of pages')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='About'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('About')}</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder={t(
                          'Enter HTML code (e.g., <p>About us...</p>) or a URL (e.g., https://example.com) to embed as iframe'
                        )}
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Supports HTML markup or iframe embedding. Enter HTML code directly, or provide a complete URL to automatically embed it as an iframe.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <SettingsFormGridItem span='full'>
                <FormField
                  control={form.control}
                  name='HomePageContent'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Home Page Content')}</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder={t('Welcome to our New API...')}
                          rows={6}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Content displayed on the home page (supports Markdown)'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </SettingsFormGridItem>

              <FormField
                control={form.control}
                name='legal.user_agreement'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('User Agreement')}</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder={t(
                          'Provide Markdown, HTML, or an external URL for the user agreement'
                        )}
                        rows={6}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Leave empty to disable the agreement requirement. Supports Markdown, HTML, or a full URL to redirect users.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='legal.privacy_policy'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Privacy Policy')}</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder={t(
                          'Provide Markdown, HTML, or an external URL for the privacy policy'
                        )}
                        rows={6}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Leave empty to disable the privacy policy requirement. Supports Markdown, HTML, or a full URL to redirect users.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </SettingsFormGrid>
          </SettingsForm>
        </Form>
      </SettingsSection>
    </>
  )
}
