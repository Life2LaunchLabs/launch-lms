'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { coachTipsApi, coachTipsKey } from '@services/coach/tips'
import { useHub } from '../HubContext'
import { CoachTip, type CoachTipPointer } from '../library/CoachTip'
import type { CoachEmote } from '../library/coachFaces'
import { firstLookTip } from './firstLookTips'

/**
 * A tip from Coach (CH-22 to CH-25). A tip with a target points at that thing on the page; one without comes from
 * Coach's spot (the edge peek on a computer, the Coach button on a phone). `more` is what Tell me more asks Coach.
 */
export type CoachTipOffer = {
  key: string; text: string; more?: string; target?: string[]; emote?: CoachEmote
  /** A page's tip that comes from Coach's spot instead of pointing into the page, so it never covers the page's own
   * controls (the goal header's ⋯ and switcher, DEV-356). It still goes away with its page. */
  atSpot?: boolean
}

/** A tip that belongs to the page it was offered on. */
const pageTip = (tip: CoachTipOffer) => Boolean(tip.target || tip.atSpot)

type CoachTipsValue = {
  /** Shows the tip unless the learner dismissed it before; one tip shows at a time. */
  offer: (tip: CoachTipOffer) => void // eslint-disable-line no-unused-vars
  dismiss: (key: string) => void // eslint-disable-line no-unused-vars
  /** A tip from Coach's spot is waiting: the spot shows it (CH-22). */
  spotTip: boolean
  /** The page says what it shows is the viewer's own (their goal), so its "your …" first-look tip may come (DEV-360). */
  markMine: (mine: boolean) => void // eslint-disable-line no-unused-vars
}

const CoachTipsContext = createContext<CoachTipsValue | null>(null)
export const useCoachTips = () => useContext(CoachTipsContext)

const PHONE = '(max-width: 767px)'
const TIP_WIDTH = 300
const GAP = 14

type Placement = { style: CSSProperties; pointer: CoachTipPointer }

/** Where a tip sits: beside its target if there's room, else under it, else over it; or by Coach's spot. */
export function placeTip(target: DOMRect | null, spot: DOMRect | null, viewport: { width: number; height: number }, phone: boolean): Placement | null {
  const width = Math.min(TIP_WIDTH, viewport.width - 24)
  const clampLeft = (left: number) => Math.max(12, Math.min(viewport.width - width - 12, left))
  if (target) {
    if (target.bottom < 0 || target.top > viewport.height) return null
    if (!phone && viewport.width - target.right >= width + GAP + 12) return { pointer: 'left', style: { top: Math.max(12, target.top + Math.min(target.height / 2, 32) - 23), left: target.right + GAP } }
    const left = clampLeft(target.left + Math.min(target.width / 2, 40) - 36)
    if (viewport.height - target.bottom >= 120) return { pointer: 'up', style: { top: target.bottom + GAP, left } }
    return { pointer: 'down', style: { bottom: viewport.height - target.top + GAP, left } }
  }
  if (!spot) return null
  if (phone) return { pointer: 'down-end', style: { bottom: viewport.height - spot.top + GAP, left: clampLeft(spot.left + spot.width / 2 + 36 - width) } }
  return { pointer: 'right', style: { top: Math.max(12, spot.top + spot.height / 2 - 23), left: Math.max(12, spot.left - width - GAP) } }
}

function findTarget(selectors: string[]): Element | null {
  for (const selector of selectors) {
    const found = [...document.querySelectorAll(`.learner-page ${selector}`)].find((node) => !node.closest('[role="dialog"]'))
    if (found) return found
  }
  return null
}

/** A heading is as wide as its row; point at its words instead. */
function targetRect(target: Element): DOMRect {
  if (!/^H[1-3]$/.test(target.tagName)) return target.getBoundingClientRect()
  const range = document.createRange()
  range.selectNodeContents(target)
  const words = range.getBoundingClientRect()
  return words.width ? words : target.getBoundingClientRect()
}

/**
 * Holds the learner's tips: which they dismissed (kept on the server, so a dismissed tip never comes back on any
 * device), which one shows now, and the first-look tip for the page they're on (CH-23).
 */
export function CoachTipsProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const hub = useHub()
  const pathname = usePathname()
  const { data, mutate } = useSWR(enabled && token ? [coachTipsKey(), token] : null, ([, t]) => coachTipsApi.mine(t), { revalidateOnFocus: false })
  const dismissed = useMemo(() => new Set(data?.dismissed || []), [data])
  const [offered, setOffered] = useState<{ tip: CoachTipOffer; path: string | null } | null>(null)
  const active = offered && (!pageTip(offered.tip) || offered.path === pathname) ? offered.tip : null
  const coachOpen = hub?.state === 'open'
  // The path whose page said it shows the viewer's own thing; any other page isn't theirs until it says so.
  const [minePath, setMinePath] = useState<string | null>(null)
  const markMine = useCallback((mine: boolean) => setMinePath(mine ? pathname : null), [pathname])
  const mine = minePath !== null && minePath === pathname

  // One tip at a time; a page's tip goes away with its page, Coach's own tips (from the spot) stay.
  const offer = useCallback((tip: CoachTipOffer) => setOffered((current) => current && (!pageTip(current.tip) || current.path === pathname) ? current : { tip, path: pathname }), [pathname])
  const dismiss = useCallback((key: string) => {
    setOffered((current) => current?.tip.key === key ? null : current)
    if (!token) return
    void mutate(async (current) => coachTipsApi.dismiss(key, token).catch(() => current), { optimisticData: (current) => ({ dismissed: [...(current?.dismissed || []), key] }), revalidate: false })
  }, [mutate, token])

  // A tip already dismissed never shows, and none shows over Coach itself.
  const shown = active && data && !dismissed.has(active.key) && !coachOpen ? active : null

  // The first look at a part of the app brings its tip, once the page has drawn.
  useEffect(() => {
    if (!enabled || !data) return
    const tip = firstLookTip(pathname, mine)
    if (!tip || dismissed.has(tip.key)) return
    const timer = window.setTimeout(() => offer(tip), 700)
    return () => window.clearTimeout(timer)
  }, [enabled, data, dismissed, offer, pathname, mine])

  // Opening Coach answers a tip from the spot (CH-22): it doesn't come back.
  const spotKey = active && !active.target ? active.key : null
  // Coach opening is the outside change here; the dismissal is saved on the server.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (coachOpen && spotKey) dismiss(spotKey) }, [coachOpen, spotKey, dismiss])

  const value = useMemo(() => ({ offer, dismiss, markMine, spotTip: Boolean(shown && !shown.target) }), [offer, dismiss, markMine, shown])
  return <CoachTipsContext.Provider value={value}>
    {children}
    {shown ? <FloatingTip tip={shown} onDismiss={() => dismiss(shown.key)} onMore={() => { dismiss(shown.key); hub?.open({ prompt: shown.more || shown.text }) }} /> : null}
  </CoachTipsContext.Provider>
}

/** The tip on the page, following its target as the page scrolls. It never blocks the page (CH-24). */
function FloatingTip({ tip, onDismiss, onMore }: { tip: CoachTipOffer; onDismiss: () => void; onMore: () => void }) {
  const [placement, setPlacement] = useState<Placement | null>(null)
  const frame = useRef(0)
  useEffect(() => {
    const measure = () => {
      const phone = window.matchMedia(PHONE).matches
      // A dialog has the learner's attention: the tip waits until it closes.
      const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]')
      const target = tip.target && !dialog ? findTarget(tip.target) : null
      const spot = tip.target ? null : document.querySelector(phone ? '[data-coach-nav-button]' : '[data-coach-peek] button')
      const next = dialog || (tip.target && !target) ? null : placeTip(target ? targetRect(target) : null, spot?.getBoundingClientRect() || null, { width: window.innerWidth, height: window.innerHeight }, phone)
      setPlacement((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next)
      frame.current = window.requestAnimationFrame(measure)
    }
    frame.current = window.requestAnimationFrame(measure)
    return () => window.cancelAnimationFrame(frame.current)
  }, [tip])
  if (!placement) return null
  return createPortal(<CoachTip text={tip.text} emote={tip.emote || 'talk'} pointer={placement.pointer} onDismiss={onDismiss} onMore={onMore}
    className="coach-tip-enter" style={{ position: 'fixed', zIndex: 'var(--z-popover)' as unknown as number, ...placement.style }} />, document.body)
}
