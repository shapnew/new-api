import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { PricingModel } from '@/features/pricing/types'
import { getPricing } from '@/features/pricing/api'

/** Playground 用的简化 pricing 数据（按 model_name 索引）。 */
export function usePlaygroundPricing(group: string) {
  const { data, isLoading } = useQuery({
    queryKey: ['playground-pricing', group],
    queryFn: getPricing,
    staleTime: 60_000,
  })

  const byModel = useMemo(() => {
    if (!data) return {} as Record<string, PricingModel>
    const map: Record<string, PricingModel> = {}
    for (const m of data.data) {
      map[m.model_name] = m
    }
    return map
  }, [data])

  const groupRatio = useMemo(() => {
    if (!data) return 1
    return data.group_ratio?.[group] ?? 1
  }, [data, group])

  return { byModel, groupRatio, isLoading }
}

/** 根据 supported_endpoint_types 判断模型类别。 */
export type ModelCategory = 'chat' | 'image' | 'video' | 'embedding' | 'unknown'

export function modelCategory(p?: PricingModel): ModelCategory {
  if (!p) return 'unknown'
  const eps = p.supported_endpoint_types ?? []
  if (eps.includes('image')) return 'image'
  if (eps.includes('video')) return 'video'
  if (eps.includes('embedding') || eps.includes('rerank')) return 'embedding'
  return 'chat'
}

/** 渲染计费徽章文本（英文 key，由翻译系统处理）。 */
export function formatPriceBadge(p: PricingModel | undefined, groupRatio: number): string {
  if (!p) return ''
  if (p.model_price > 0) {
    // per-call pricing: "¥X.XXXX/call" format
    return `$${(p.model_price * groupRatio).toFixed(4)}/call`
  }
  if (p.model_ratio > 0) {
    const input = p.model_ratio * 2 * groupRatio
    const output = p.model_ratio * p.completion_ratio * 2 * groupRatio
    return `$${input.toFixed(3)}-${output.toFixed(3)}/M tokens`
  }
  if (p.billing_mode === 'tiered_expr') return 'tiered'
  return ''
}
