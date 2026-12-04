'use client'
import React, { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { OrgLogo } from '@components/Objects/OrgLogo'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useOrg } from '@components/Contexts/OrgContext'
import { usePathname } from 'next/navigation'
import { ChatCircleDots, GearSix, SidebarSimple, SignOut } from '@phosphor-icons/react'
import { signOut } from '@components/Contexts/AuthContext'
import { openCandidatePanel } from '@components/Candidate/CandidateExperience'
import { useJoinBannerVisible, JOIN_BANNER_HEIGHT } from '@components/Objects/Banners/OrgJoinBanner'
import { GuestHeader } from '@components/Objects/Menus/GuestHeader'
import ExperienceSwitcher from '@components/Objects/Menus/ExperienceSwitcher'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip'
import { getPrimaryOrgMenuItems, OrgMenuNavItem } from './OrgMenuLinks'
import OrgMenuMobile, { NavItemControl, NAV_ACTIVE_CLASS } from './OrgMenuMobile'
import { useHub } from '@components/Hub/HubContext'
import { cn } from '@/lib/utils'
import { useConnectCounts } from '@components/Connect/useConnect'
import { useMySupports } from '@components/Epp/SupportAsk'
import { useTranslation } from 'react-i18next'

const DESKTOP_NAV_COLLAPSED_WIDTH = '44px'
const DESKTOP_NAV_EXPANDED_WIDTH = '264px'
const DESKTOP_NAV_STORAGE_KEY = 'org-menu-collapsed'

export const OrgMenu = (props: { orgslug: string; compact?: boolean }) => {
  const orgslug = props.orgslug
  const session = useLHSession() as any
  const org = useOrg() as any
  const pathname = usePathname()
  const hub = useHub()
  const { t } = useTranslation()
  const [isDesktopExpanded, setIsDesktopExpanded] = useState(() => {
    if (typeof window === 'undefined') return true
    return window.localStorage.getItem(DESKTOP_NAV_STORAGE_KEY) !== 'true'
  })
  const { isVisible: isJoinBannerVisible } = useJoinBannerVisible()
  // Invitations and notices from organizations arrive in Connect now.
  const connect = useConnectCounts()
  // The learner's Education Plan, once a school supports them or asks to (DEV-111).
  const schoolSupport = useMySupports()
  const planSchool = schoolSupport.active[0]?.org || schoolSupport.open[0]?.org
  const topOffset = isJoinBannerVisible ? JOIN_BANNER_HEIGHT : 0
  const config = org?.config?.config
  const hideOrgName = config?.customization?.general?.hide_org_name || config?.general?.hide_org_name || false
  // A wide logo is usually a wordmark that already says the name; the name beside it would only be cut short.
  const [wordmarkLogo, setWordmarkLogo] = React.useState(false)
  const isActivityPage = pathname?.includes('/activity/')
  const isCoursePage = /^\/course\/[^/]+$/.test(pathname || '')
  const isPublicCourseExperience = isCoursePage || isActivityPage
  if (session?.status === 'unauthenticated') {
    if (isPublicCourseExperience) {
      return null
    }
    return <GuestHeader orgslug={orgslug} />
  }

  const primaryNavItems = getPrimaryOrgMenuItems({
    pathname,
    hubOpen: hub?.state === 'open',
    // Invitations and notices arrive as chat messages, so unread chats cover them.
    connectWaiting: connect.unread + connect.requests > 0,
    educationPlan: planSchool ? { href: routePaths.org.epp(planSchool.slug), waiting: schoolSupport.open.some((item) => item.status === 'requested') } : null,
    t,
  }).filter((item) => item.show)

  const isDesktopNavExpanded = isDesktopExpanded && !props.compact
  const desktopNavWidth = isDesktopNavExpanded
    ? DESKTOP_NAV_EXPANDED_WIDTH
    : DESKTOP_NAV_COLLAPSED_WIDTH

  const setDesktopExpanded = (expanded: boolean) => {
    setIsDesktopExpanded(expanded)
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(DESKTOP_NAV_STORAGE_KEY, String(!expanded))
    }
  }
  const openFeedback = () => {
    openCandidatePanel('feedback')
  }

  return (
    <>
      <aside
        className={cn(
          'group/sidebar hidden overflow-hidden md:flex md:self-start md:shrink-0 transition-[width,opacity,transform] duration-300 ease-out',
          isActivityPage
            ? 'pointer-events-none md:w-0 -translate-x-4 opacity-0'
            : isDesktopNavExpanded
              ? 'md:w-[264px] translate-x-0 opacity-100'
              : 'md:w-11 translate-x-0 opacity-100'
        )}
        style={{
          top: topOffset,
          height: `calc(100dvh - ${topOffset}px - var(--candidate-experience-height, 0px) - var(--demo-bar-height, 0px))`,
          position: 'sticky',
          zIndex: 'var(--z-sticky)',
        }}
      >
        <div
          className="flex h-full min-h-0 w-full"
          style={{
            width: desktopNavWidth,
          }}
        >
          <div
            className={cn(
              'flex h-full min-h-0 flex-col overflow-hidden py-6 transition-[width] duration-200 ease-out',
              isDesktopNavExpanded ? 'px-4' : 'px-0'
            )}
            style={{
              width: desktopNavWidth,
            }}
          >
            <div className={cn('flex h-10 items-center', isDesktopNavExpanded ? 'justify-between gap-2' : 'justify-center')}>
              {isDesktopNavExpanded ? (
                <ExperienceSwitcher
                  current={{ side: 'user' }}
                  homeHref={getUriWithOrg(orgslug, '/')}
                  tone="light"
                  className="flex h-10 w-full min-w-0 items-center gap-3 overflow-hidden rounded-2xl pl-1 pr-2 transition-colors hover:bg-foreground/[0.05]"
                >
                  <div className="flex h-10 shrink-0 items-center justify-center">
                    {org?.logo_image ? (
                      <OrgLogo
                        org={org}
                        alt={org?.name || 'Logo'}
                        className="h-10 w-auto max-w-[120px] object-contain"
                        ref={(image) => { if (image?.complete && image.naturalWidth) setWordmarkLogo(isWordmark(image)) }}
                        onLoad={(event) => setWordmarkLogo(isWordmark(event.currentTarget))}
                      />
                    ) : (
                      <LaunchLMSIcon />
                    )}
                  </div>
                  <div className="flex min-w-0 items-center">
                    {org?.logo_image ? (
                      !hideOrgName && !wordmarkLogo && (
                        <span className="truncate text-sm font-semibold text-foreground">
                          {org?.name}
                        </span>
                      )
                    ) : (
                      <LaunchLMSLogo />
                    )}
                  </div>
                </ExperienceSwitcher>
              ) : (
                <div className="relative h-10 w-10">
                  <Link
                    href={getUriWithOrg(orgslug, '/')}
                    data-sidebar-logo
                    className="absolute inset-0 flex items-center justify-center overflow-hidden transition-opacity duration-150 group-hover/sidebar:pointer-events-none group-hover/sidebar:opacity-0"
                  >
                    {org?.logo_image ? (
                      <OrgLogo
                        org={org}
                        alt="Logo"
                        className="h-10 w-auto max-w-[40px] object-contain"
                      />
                    ) : (
                      <LaunchLMSIcon />
                    )}
                  </Link>
                  <TooltipProvider delayDuration={0}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={() => setDesktopExpanded(true)}
                          className="absolute inset-0 flex items-center justify-center rounded-2xl text-muted-foreground opacity-0 transition-colors transition-opacity duration-150 hover:bg-foreground/[0.06] hover:text-foreground group-hover/sidebar:opacity-100"
                          aria-label={t('nav.open_sidebar')}
                        >
                          <SidebarSimple size={20} weight="bold" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="text-xs">
                        {t('nav.open_sidebar')}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              )}
              {isDesktopNavExpanded ? (
                <button
                  type="button"
                  onClick={() => setDesktopExpanded(false)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                  aria-label={t('nav.collapse_sidebar')}
                >
                  <SidebarSimple size={20} weight="bold" />
                </button>
              ) : null}
            </div>

            <div className="mt-6 flex min-h-0 flex-1 flex-col justify-center">
              <nav className={cn('flex flex-col gap-1', isDesktopNavExpanded ? 'items-stretch' : 'items-center')}>
                {/* Coach sits at the page's right edge on a computer (CH-20), so the sidebar leaves it out. */}
                {primaryNavItems.filter((item) => item.action !== 'hub').map((item) => (
                  <SidebarItem
                    key={item.href || item.label}
                    item={item}
                    orgslug={orgslug}
                    isExpanded={isDesktopNavExpanded}
                  />
                ))}
              </nav>
            </div>

            <div className={cn('mt-auto flex flex-col pt-6', isDesktopNavExpanded ? 'items-stretch' : 'items-center')}>
              <FeedbackSidebarButton onClick={openFeedback} isExpanded={isDesktopNavExpanded} />
              <SettingsSidebarLink orgslug={orgslug} isExpanded={isDesktopNavExpanded} active={Boolean(pathname?.includes('/account'))} />
              <SignOutSidebarButton isExpanded={isDesktopNavExpanded} />
            </div>
          </div>
        </div>
      </aside>

      <OrgMenuMobile items={primaryNavItems.filter((item) => !item.desktopOnly)} orgslug={orgslug} hidden={Boolean(isActivityPage)} />

    </>
  )
}

function SidebarItem({
  item,
  orgslug,
  muted = false,
  isExpanded = false,
}: SidebarItemProps) {
  const baseClass = item.active
    ? NAV_ACTIVE_CLASS
    : muted
      ? 'text-muted-foreground hover:bg-foreground/[0.05] hover:text-muted-foreground'
      : 'text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground'

  const sharedClass = cn(
    'relative flex h-11 items-center rounded-2xl transition-colors',
    isExpanded
      ? 'w-full justify-start gap-1 pl-0.5 pr-3'
      : 'w-11 justify-center',
    baseClass
  )

  const content = (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center">{item.icon}</span>
      <span
        className={cn(
          'truncate text-sm',
          isExpanded ? 'inline' : 'hidden',
          item.active ? 'font-semibold' : 'font-medium'
        )}
      >
        {item.label}
      </span>
    </>
  )

  const element = <NavItemControl item={item} orgslug={orgslug} className={sharedClass} dot={item.dot && !item.active}>{content}</NavItemControl>

  if (isExpanded) {
    return element
  }

  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{element}</TooltipTrigger>
        <TooltipContent side="right" className="text-xs">
          {item.label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function FeedbackSidebarButton({ onClick, isExpanded }: { onClick: () => void; isExpanded: boolean }) {
  const { t } = useTranslation()
  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('nav.send_feedback')}
      className={cn(
        'relative flex h-11 items-center rounded-2xl text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground',
        isExpanded ? 'w-full justify-start gap-1 pl-0.5 pr-3' : 'w-11 justify-center'
      )}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center"><ChatCircleDots size={22} weight="fill" /></span>
      <span className={cn('truncate text-sm font-medium', isExpanded ? 'inline' : 'hidden')}>{t('nav.feedback')}</span>
    </button>
  )

  if (isExpanded) return button

  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right" className="text-xs">{t('nav.feedback')}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

type SidebarItemProps = {
  item: OrgMenuNavItem
  orgslug: string
  muted?: boolean
  isExpanded?: boolean
}

/** Settings sits under Feedback and looks like it: the account, appearance and the rest are one page. */
function SettingsSidebarLink({ orgslug, isExpanded, active }: { orgslug: string; isExpanded: boolean; active: boolean }) {
  const { t } = useTranslation()
  const link = (
    <Link
      href={getUriWithOrg(orgslug, routePaths.owner.account.root())}
      aria-label={t('nav.settings')}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex h-11 items-center rounded-2xl transition-colors',
        active ? NAV_ACTIVE_CLASS : 'text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground',
        isExpanded ? 'w-full justify-start gap-1 pl-0.5 pr-3' : 'w-11 justify-center'
      )}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center"><GearSix size={22} weight="fill" /></span>
      <span className={cn('truncate text-sm', active ? 'font-semibold' : 'font-medium', isExpanded ? 'inline' : 'hidden')}>{t('nav.settings')}</span>
    </Link>
  )

  if (isExpanded) return link

  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right" className="text-xs">{t('nav.settings')}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/** Sign out, at the very bottom of the navigation bar (PF-3; it used to close the Settings page). On a phone it's in
 * the portfolio's settings menu. */
function SignOutSidebarButton({ isExpanded }: { isExpanded: boolean }) {
  const { t } = useTranslation()
  const button = (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: '/' })}
      aria-label={t('settings.sign_out')}
      data-testid="nav-sign-out"
      className={cn(
        'relative flex h-11 items-center rounded-2xl text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400',
        isExpanded ? 'w-full justify-start gap-1 pl-0.5 pr-3' : 'w-11 justify-center'
      )}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center"><SignOut size={22} weight="bold" /></span>
      <span className={cn('truncate text-sm font-medium', isExpanded ? 'inline' : 'hidden')}>{t('settings.sign_out')}</span>
    </button>
  )

  if (isExpanded) return button

  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right" className="text-xs">{t('settings.sign_out')}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/** Whether a logo is wide enough to be a wordmark; measured on load, or at once when the browser already had it. */
const isWordmark = (image: HTMLImageElement) => image.naturalWidth > image.naturalHeight * 1.8

const LaunchLMSLogo = () => {
  return (
    <Image
      src="/logo-text.svg"
      alt="Life2Launch logo"
      width={133}
      height={40}
      style={{ height: 'auto' }}
    />
  )
}

const LaunchLMSIcon = () => {
  return (
    <Image
      src="/logo-icon.svg"
      alt="Life2Launch logo"
      width={40}
      height={40}
      className="h-10 w-10"
    />
  )
}
