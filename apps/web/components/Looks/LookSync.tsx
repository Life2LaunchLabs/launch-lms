'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { DEFAULT_LOOK, SIGNED_OUT_PATH, applyLook, isLook, storedAccent, storedLook } from './looks'
import type { LookId } from './looks'

/** The account's look as the session carries it (user.details.look), or null when the account has none saved. */
export function accountLook(user: any): { look: LookId; accent: string | null } | null {
  const saved = user?.details?.look
  if (!saved || !isLook(saved.look)) return null
  return { look: saved.look, accent: typeof saved.accent === 'string' ? saved.accent : null }
}

/**
 * Keeps the app in the right look as pages change. The signed-out pages (sign in, sign up, onboarding, the public
 * pages) always wear Launch, without forgetting this browser's own look. Once someone is signed in their account's
 * look follows them to any device: the one they picked, Playful for accounts made before Launch, else Launch.
 * A portfolio being visited holds its owner's look while it is open (VisitorPage pins it).
 */
export function LookSync() {
  const pathname = usePathname() || ''
  const session = useLHSession() as any
  const user = session?.data?.user
  const saved = accountLook(user)
  const signedIn = Boolean(user?.id)
  const signedOutPage = SIGNED_OUT_PATH.test(pathname)
  const look = saved?.look || null
  const accent = saved?.accent || null

  useEffect(() => {
    const root = document.documentElement
    if ('lookPinned' in root.dataset) return
    if (signedOutPage) {
      if (root.dataset.look !== DEFAULT_LOOK || 'accent' in root.dataset) applyLook(DEFAULT_LOOK, null, false)
      return
    }
    if (!signedIn) {
      // Leaving a signed-out page without signing in: this browser's own look comes back.
      const own = storedLook() || DEFAULT_LOOK
      if (root.dataset.look !== own) applyLook(own, storedAccent(), false)
      return
    }
    const next = look || DEFAULT_LOOK
    if (root.dataset.look !== next || storedLook() !== next || storedAccent() !== accent) applyLook(next, accent)
  }, [signedOutPage, signedIn, look, accent])

  return null
}
