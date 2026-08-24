import { Link } from '@tanstack/react-router'
import { Check, ArrowRight, Sparkles, Building2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { AnimateInView } from '@/components/animate-in-view'
import { Badge } from '@/components/ui/badge'

interface PricingPreviewProps {
  className?: string
}

interface PricingTier {
  id: string
  name: string
  price: string
  priceSub: string
  description: string
  features: string[]
  cta: string
  variant: 'default' | 'primary' | 'ghost'
  icon: React.ReactNode
  featured?: boolean
}

export function PricingPreview(_props: PricingPreviewProps) {
  const { t } = useTranslation()

  const tiers: PricingTier[] = [
    {
      id: 'trial',
      name: t('体验版'),
      price: '¥0',
      priceSub: t('注册即用'),
      description: t('零门槛注册即可体验,先跑通再充值。'),
      features: [
        t('注册即可使用'),
        t('接入全部 100+ 模型'),
        t('标准智能路由'),
        t('社区文档与支持'),
      ],
      cta: t('免费开始'),
      variant: 'ghost',
      icon: <Sparkles className='size-4' />,
    },
    {
      id: 'developer',
      name: t('开发者 · 按量付费'),
      price: '7–9 折',
      priceSub: t('官方价'),
      description: t('用多少付多少,额度永不过期,生产环境首选。'),
      features: [
        t('主流模型低至官方 7 折'),
        t('高优先级路由 + 故障自动转移'),
        t('负载均衡,多上游冗余'),
        t('实时用量统计与调用日志'),
        t('额度永不过期'),
      ],
      cta: t('立即充值'),
      variant: 'primary',
      icon: <ArrowRight className='size-4' />,
      featured: true,
    },
    {
      id: 'enterprise',
      name: t('企业版'),
      price: t('定制'),
      priceSub: t('按需报价'),
      description: t('为团队与高并发场景定制,稳定性与合规并重。'),
      features: [
        t('专属高速通道 + SLA 保障'),
        t('独立速率上限 / 私有部署'),
        t('发票与对公转账'),
        t('专属技术支持'),
      ],
      cta: t('联系我们'),
      variant: 'ghost',
      icon: <Building2 className='size-4' />,
    },
  ]

  return (
    <section className='relative z-10 px-6 py-24 md:py-32'>
      <div className='mx-auto max-w-6xl'>
        <AnimateInView className='mb-16 text-center'>
          <p className='text-muted-foreground mb-3 text-xs font-medium tracking-widest uppercase'>
            {t('定价')}
          </p>
          <h2 className='text-2xl font-bold tracking-tight md:text-3xl'>
            {t('透明计费 · 按用量付费')}
          </h2>
          <p className='text-muted-foreground mx-auto mt-4 max-w-lg text-sm leading-relaxed'>
            {t(
              '无月费、无最低消费。充值额度永不过期,主流模型低至官方'
            )}{' '}
            <b className='text-foreground'>7 {t('折')}</b>。
          </p>
        </AnimateInView>

        <div className='grid gap-6 md:grid-cols-3'>
          {tiers.map((tier, i) => (
            <AnimateInView
              key={tier.id}
              delay={i * 80}
              animation='scale-in'
            >
              <div
                className={`relative flex h-full flex-col rounded-xl border p-7 transition-colors ${
                  tier.featured
                    ? 'border-violet-500/40 bg-violet-500/5'
                    : 'border-border/40 bg-background'
                }`}
              >
                {tier.featured && (
                  <Badge className='absolute -top-2.5 left-7 bg-violet-500 text-white'>
                    {t('最受欢迎')}
                  </Badge>
                )}

                <div className='mb-1 flex items-center gap-2'>
                  {tier.icon}
                  <h3 className='text-sm font-semibold'>{tier.name}</h3>
                </div>

                <div className='mt-3 mb-1'>
                  <span className='bg-gradient-to-r from-blue-400 to-violet-500 bg-clip-text text-3xl font-bold text-transparent'>
                    {tier.price}
                  </span>
                  <span className='text-muted-foreground ml-1.5 text-xs'>
                    {tier.priceSub}
                  </span>
                </div>

                <p className='text-muted-foreground mb-5 text-xs leading-relaxed'>
                  {tier.description}
                </p>

                <ul className='mb-6 flex-1 space-y-2.5'>
                  {tier.features.map((feat) => (
                    <li
                      key={feat}
                      className='flex items-start gap-2 text-xs'
                    >
                      <Check className='mt-0.5 size-3.5 shrink-0 text-emerald-400' />
                      <span className='text-muted-foreground'>{feat}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  variant={
                    tier.variant === 'primary' ? 'default' : 'outline'
                  }
                  className={`w-full ${
                    tier.variant === 'ghost'
                      ? 'border-border/50 hover:border-border hover:bg-muted/50'
                      : ''
                  }`}
                  render={<Link to='/pricing' />}
                >
                  {tier.cta}
                </Button>
              </div>
            </AnimateInView>
          ))}
        </div>

        <AnimateInView delay={300} className='mt-10 text-center'>
          <p className='text-muted-foreground text-xs'>
            💡 {t('实际价格以后台实时计费为准,详见')}{' '}
            <Link to='/pricing' className='text-violet-400 underline underline-offset-2'>
              {t('定价页')}
            </Link>
          </p>
        </AnimateInView>
      </div>
    </section>
  )
}
