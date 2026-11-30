'use client'
import { useOrgMembership } from '@components/Contexts/OrgContext'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { getUriWithOrg } from '@services/config/config'
import { UserPlus } from 'lucide-react'
import { createContext, useContext, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

// Height of the banner in pixels
export const JOIN_BANNER_HEIGHT = 48
// Published while the banner shows, so sticky headers and full-height views sit below it (DEV-258, DEV-261).
export const JOIN_BANNER_VAR = '--join-banner-h'

// Context to share banner visibility state
const JoinBannerContext = createContext<{ isVisible: boolean }>({ isVisible: false })

export function useJoinBannerVisible() {
  return useContext(JoinBannerContext)
}

export function OrgJoinBannerProvider({ children }: { children: React.ReactNode }) {
  const { isUserPartOfTheOrg } = useOrgMembership()
  const session = useLHSession() as any

  const shouldShow = session.status === 'authenticated' && !isUserPartOfTheOrg

  return (
    <JoinBannerContext.Provider value={{ isVisible: shouldShow }}>
      {children}
    </JoinBannerContext.Provider>
  )
}

export function OrgJoinBanner() {
  const { t } = useTranslation()
  const { org, isUserPartOfTheOrg, orgslug } = useOrgMembership()
  const session = useLHSession() as any
  const shown = session.status === 'authenticated' && !isUserPartOfTheOrg

  useEffect(() => {
    if (!shown) return
    const root = document.documentElement
    root.style.setProperty(JOIN_BANNER_VAR, `${JOIN_BANNER_HEIGHT}px`)
    return () => { root.style.removeProperty(JOIN_BANNER_VAR) }
  }, [shown])

  // Only show banner for authenticated users who are not part of the org
  if (!shown) {
    return null
  }

  // The banner is fixed at the top; the spacer under it pushes the page down by its height, so nothing hides beneath it.
  return (
    <>
    <div aria-hidden="true" data-canvas-hide className="org-join-banner-spacer shrink-0 print:hidden" style={{ height: JOIN_BANNER_HEIGHT }} />
    <div
      data-canvas-hide
      className="org-join-banner fixed top-[var(--test-persona-bar-h,0px)] left-0 right-0 bg-gradient-to-r from-yellow-500 to-amber-500 text-white"
      style={{ zIndex: 'var(--z-nav-menu)', height: JOIN_BANNER_HEIGHT }}
    >
      <div className="w-full max-w-(--breakpoint-2xl) mx-auto px-4 sm:px-6 lg:px-8 flex items-center h-full">
        <div className="flex items-center space-x-3">
          <UserPlus size={20} className="flex-shrink-0" />
          <p className="text-sm font-medium">
            {t('banner.viewing_as_guest', { name: org?.name })}{' '}
            <a
              href={getUriWithOrg(orgslug, '/signup')}
              className="underline hover:no-underline font-bold"
            >
              {t('banner.join_organization')}
            </a>{' '}
            {t('banner.to_access_features')}
          </p>
        </div>
      </div>
    </div>
    </>
  )
}
