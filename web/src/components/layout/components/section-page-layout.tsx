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
  Children,
  isValidElement,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'

import { usePageFooterOffset } from '@/components/fox/lib/use-page-footer-offset'
import { cn } from '@/lib/utils'

import { Main } from './main'
import { PageFooterProvider } from './page-footer'

type SlotProps = { children?: ReactNode }

function SectionPageLayoutTitle(_props: SlotProps) {
  return null
}
SectionPageLayoutTitle.displayName = 'SectionPageLayout.Title'

function SectionPageLayoutActions(_props: SlotProps) {
  return null
}
SectionPageLayoutActions.displayName = 'SectionPageLayout.Actions'

function SectionPageLayoutContent(_props: SlotProps) {
  return null
}
SectionPageLayoutContent.displayName = 'SectionPageLayout.Content'

function SectionPageLayoutBreadcrumb(_props: SlotProps) {
  return null
}
SectionPageLayoutBreadcrumb.displayName = 'SectionPageLayout.Breadcrumb'

function SectionPageLayoutDescription(_props: SlotProps) {
  return null
}
SectionPageLayoutDescription.displayName = 'SectionPageLayout.Description'

export type SectionPageLayoutProps = {
  children: ReactNode
  fixedContent?: boolean
  stackActionsOnMobile?: boolean
  /**
   * FoxAPI display header: a serif page title like the console overview,
   * with the optional Description slot underneath. Used by the primary
   * console pages (API keys, wallet, usage logs, model square).
   */
  display?: boolean
}

function fixedContentClass(props: SectionPageLayoutProps) {
  if (!props.fixedContent) return 'overflow-auto'
  // Display pages keep their own inner scroll on desktop, but phones have
  // too little height for a pinned header: there the whole page scrolls.
  return props.display ? 'overflow-auto md:overflow-hidden' : 'overflow-hidden'
}

export function SectionPageLayout(props: SectionPageLayoutProps) {
  const [footerContainer, setFooterContainer] = useState<HTMLDivElement | null>(
    null
  )

  let title: ReactNode = null
  let actions: ReactNode = null
  let content: ReactNode = null
  let breadcrumb: ReactNode = null
  let description: ReactNode = null

  // Floating buttons (QQ support) read the footer height to stay clear of pagination.
  usePageFooterOffset(footerContainer)

  Children.forEach(props.children, (node) => {
    if (!isValidElement(node)) return
    const child = node as ReactElement<SlotProps>
    if (child.type === SectionPageLayoutTitle) title = child.props.children
    else if (child.type === SectionPageLayoutActions) {
      actions = child.props.children
    } else if (child.type === SectionPageLayoutContent) {
      content = child.props.children
    } else if (child.type === SectionPageLayoutBreadcrumb) {
      breadcrumb = child.props.children
    } else if (child.type === SectionPageLayoutDescription) {
      description = child.props.children
    }
  })

  const gutter = props.display ? 'px-3 sm:px-6' : 'px-3 sm:px-4'

  return (
    <PageFooterProvider container={footerContainer}>
      <Main>
        <div
          className={cn(
            'shrink-0',
            gutter,
            props.display
              ? 'pt-4 pb-3 sm:pt-6 sm:pb-4'
              : 'pt-3 pb-2.5 sm:pt-5 sm:pb-3'
          )}
        >
          {breadcrumb != null && (
            <div className='mb-2 sm:mb-3'>{breadcrumb}</div>
          )}
          <div
            className={cn(
              'flex flex-wrap justify-between gap-x-3 gap-y-2 sm:gap-x-4',
              props.display ? 'items-end' : 'items-center'
            )}
          >
            <div
              className={
                props.stackActionsOnMobile || props.display
                  ? 'min-w-0 flex-1 max-sm:basis-full'
                  : 'min-w-0 flex-1'
              }
            >
              {props.display ? (
                <h1 className='font-fox-serif text-foreground text-[clamp(1.6rem,2.6vw,2.2rem)] leading-tight font-semibold text-balance'>
                  {title}
                </h1>
              ) : (
                <h2 className='truncate text-base font-bold tracking-tight sm:text-lg'>
                  {title}
                </h2>
              )}
              {description != null && (
                <p className='text-muted-foreground mt-1 max-w-3xl text-[13.5px] leading-relaxed sm:text-sm'>
                  {description}
                </p>
              )}
            </div>
            {actions != null && (
              <div className='flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:gap-x-4'>
                {actions}
              </div>
            )}
          </div>
        </div>

        <div
          className={cn(
            'min-h-0 flex-1 pt-1 sm:pt-1.5',
            gutter,
            fixedContentClass(props),
            // Display pages scroll as one column: leave room to lift the
            // last row above floating buttons (QQ support group).
            props.display && !props.fixedContent ? 'pb-20' : 'pb-3 sm:pb-4'
          )}
        >
          {content}
        </div>

        <div
          ref={setFooterContainer}
          data-page-footer=''
          className={cn(
            'bg-background shrink-0 border-t py-2.5 empty:hidden sm:py-3',
            gutter
          )}
        />
      </Main>
    </PageFooterProvider>
  )
}

SectionPageLayout.Title = SectionPageLayoutTitle
SectionPageLayout.Actions = SectionPageLayoutActions
SectionPageLayout.Content = SectionPageLayoutContent
SectionPageLayout.Breadcrumb = SectionPageLayoutBreadcrumb
SectionPageLayout.Description = SectionPageLayoutDescription
