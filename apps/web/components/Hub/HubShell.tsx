'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { Sparkle } from '@phosphor-icons/react'
import useSWR from 'swr'
import { usePageTitle } from '@components/Contexts/PageTitleContext'
import { formatAppPageTitle, resolveAppPageTitle } from '@services/routing/pageTitles'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import type { HubEditOperation, HubEditRun } from '@services/hub/advisor'
import type { Resource } from '@services/resources/resources'
import { HubContext, type HubCoachIntent, type HubCoachState, type HubContextValue, type HubEditContinuation, type HubEditReviewItem, type HubSurface, type HubTab } from './HubContext'
import HubConversation from './conversation/HubConversation'
import useHubGestures from './useHubGestures'
import { tuckOnNavigation } from './hubLayout'
import { CoachAvatarProvider } from './library/CoachAvatarContext'
import { CoachEdgePeek } from './library/CoachEdgePeek'
import { CoachTipsProvider, useCoachTips } from './tips/CoachTips'
import { coachFaceApi, coachFaceKeys } from '@services/coach/face'
import { publishSandboxSurface } from '@components/CoachSandbox/sandboxStore'
import { tr } from '@/lib/tr'
import './hub.css'

const PHONE = '(max-width: 767px)'
// Below this the admin side (sidebar, page and panel) can't fit side by side, so Threads and Coach slide over the page.
const COMPACT = '(max-width: 1279px)'

function subscribeTo(media: string) {
  return (onChange: () => void) => {
    const query = window.matchMedia(media)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }
}
const subscribePhone = subscribeTo(PHONE)
const subscribeCompact = subscribeTo(COMPACT)
const MIN_WIDTH = 320
const MAX_WIDTH = 720
const PAGE_MIN = 560

/** The query parameters other pages (and the old /hub and /coach URLs) use to hand something to Coach. */
export const HUB_INTENT_PARAMS = { open: 'coach', conversation: 'coach_conversation', prompt: 'coach_prompt', resource: 'coach_resource', room: 'coach_room' } as const
/** Links shared before the rename to Coach still use the ``hub`` names. */
const LEGACY_INTENT_PARAMS = { open: 'hub', conversation: 'hub_conversation', prompt: 'hub_prompt', resource: 'hub_resource', room: 'hub_room' } as const

/** The Threads tab's content, given whether it shows and the thread it has open. */
export type HubThreadsTab = (state: { active: boolean; target: unknown; setTarget: (target: unknown) => void; close: () => void }) => ReactNode // eslint-disable-line no-unused-vars

/**
 * The learner app's frame (and, for staff, the admin side's): navigation and Coach sit on an outside surface, the page is a
 * card on it. Coach is open (page aside or narrowed), at the edge (page back, Coach's edge
 * still showing because a conversation exists), or closed. The conversation is one
 * stable instance beside the routed page, so navigating never interrupts it.
 */
export default function HubShell({ children, orgslug, orgId, focused = false, threads }: { children: ReactNode; orgslug: string; orgId?: number; focused?: boolean; threads?: HubThreadsTab }) {
  const pathname = usePathname()
  const search = useSearchParams()
  const pageTitle = usePageTitle()
  const session = useLHSession() as any
  const userId = session?.data?.user?.id
  const setPageTitle = pageTitle?.setPageTitle
  const storageKey = `launchlms:hub-coach:${orgId || orgslug}:${userId || 'signed-out'}`
  const continuationStorageKey = `launchlms:hub-edit-continuation:${orgslug}:${userId || 'signed-out'}`
  const shellRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const [state, setState] = useState<HubCoachState>('closed')
  const [tab, setTab] = useState<HubTab>('coach')
  const [threadTarget, setThreadTarget] = useState<unknown>(null)
  const [started, setStarted] = useState(false)
  const [unread, setUnread] = useState(false)
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false)
  const compact = useSyncExternalStore(subscribeCompact, () => window.matchMedia(COMPACT).matches, () => false)
  // The admin side on a narrow desktop: the panel slides over the page instead of narrowing it.
  const overlay = Boolean(threads) && compact && !phone && !focused
  const [frozenY, setFrozenY] = useState<number | null>(null)
  // Full screen (DEV-355): a computer only, and only while Coach is out; putting Coach away leaves it.
  const [fullAsked, setFullAsked] = useState(false)
  const canFull = !phone && !focused
  const full = fullAsked && canFull && state === 'open'
  const fullLeft = useFullScreenLeft(shellRef, full)
  const [intent, setIntent] = useState<(HubCoachIntent & { id: number }) | null>(null)
  const [endSignal, setEndSignal] = useState(0)
  const [width, setWidth] = useState(400)
  const [surface, setSurface] = useState<HubSurface | null>(null)
  const [editRun, setEditRun] = useState<HubEditRun | null>(null)
  const [editOperations, setEditOperations] = useState<HubEditOperation[]>([])
  const [editReviewItems, setEditReviewItems] = useState<HubEditReviewItem[]>([])
  const [editContinuations, setEditContinuations] = useState<HubEditContinuation[]>([])
  const currentSurface = surface?.path === pathname ? surface : null
  // Coach's face everywhere: the default art pack, or the avatar set a platform admin turned on (CH-50).
  const { data: face } = useSWR(coachFaceKeys.face(), coachFaceApi.face, { revalidateOnFocus: false })

  // Restore where Coach was for this session and this learner.
  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(storageKey) as HubCoachState | null
      // Browser storage is only readable after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (stored === 'open' || stored === 'edge') setState(stored === 'open' && window.matchMedia(PHONE).matches ? 'edge' : stored)
    } catch { /* Coach starts closed without storage */ }
  }, [storageKey])
  useEffect(() => { try { window.sessionStorage.setItem(storageKey, state) } catch { /* optional */ } }, [state, storageKey])


  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem('launchlms:hub-companion-width'))
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Number.isFinite(stored) && stored >= MIN_WIDTH) setWidth(Math.min(stored, MAX_WIDTH))
    } catch { /* the default width is fine */ }
  }, [])

  const open = useCallback((next?: HubCoachIntent) => {
    // On phones the page freezes in place as a card while Coach is out; remember where it was scrolled.
    if (window.matchMedia(PHONE).matches) setFrozenY((current) => current ?? window.scrollY)
    setState('open')
    setTab('coach')
    setUnread(false)
    if (next && (next.prompt || next.starter || next.conversation || next.resource || next.room)) setIntent({ ...next, id: Date.now() })
  }, [])
  const openThreads = useCallback((target?: unknown) => {
    if (!threads) return
    if (window.matchMedia(PHONE).matches) setFrozenY((current) => current ?? window.scrollY)
    if (target !== undefined) setThreadTarget(target)
    setTab('threads')
    setState('open')
  }, [threads])
  const tuck = useCallback(() => setState((current) => current === 'closed' ? current : started ? 'edge' : 'closed'), [started])
  const end = useCallback(() => { setEndSignal((value) => value + 1); setState('closed'); setUnread(false) }, [])
  useEffect(() => { if (state !== 'open') setFullAsked(false) }, [state]) // eslint-disable-line react-hooks/set-state-in-effect
  const setFullScreen = useCallback((on: boolean) => setFullAsked(on), [])
  const toggle = useCallback(() => (state === 'open' && tab === 'coach' ? tuck() : open()), [open, state, tab, tuck])
  const attach = useCallback((resource: Resource) => open({ resource: resource.resource_uuid }), [open])
  const onReply = useCallback(() => setUnread((current) => current || state !== 'open'), [state])

  // On a phone, moving to another page (the tab bar, a link) puts Coach back so the page shows.
  // This runs before the URL hand-off below, so a link that asks for Coach still opens it.
  const lastPath = useRef<string | null>(null)
  // A link that asked for Coach (?coach=open) keeps it open through the redirects the page then makes by
  // itself; those replace the history entry, while the tab bar, links and Back add or move between entries.
  const openedByLink = useRef(false)
  const historyLength = useRef<number | null>(null)
  const poppedHistory = useRef(false)
  useEffect(() => {
    const onPop = () => { poppedHistory.current = true }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  useEffect(() => {
    const from = lastPath.current
    lastPath.current = pathname
    const length = window.history.length
    const replaced = historyLength.current !== null && length === historyLength.current && !poppedHistory.current
    historyLength.current = length
    poppedHistory.current = false
    const redirect = openedByLink.current && replaced
    if (from !== null && from !== pathname && !redirect) openedByLink.current = false
    // The route is the external change here: Coach steps aside for the page that was opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tuckOnNavigation({ phone, state, from, to: pathname, redirect })) tuck()
    // A new page starts where it scrolls itself (top, or a section it was linked to), not where the
    // last page was frozen: putting the old spot back sent Settings away from Coach memory (DEV-144).
    if (from !== null && from !== pathname) setFrozenY(null)
  }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  // Other pages and old links hand work to Coach through the URL; take it once and tidy the URL.
  useEffect(() => {
    const names = search.get(HUB_INTENT_PARAMS.open) === 'open' ? HUB_INTENT_PARAMS : search.get(LEGACY_INTENT_PARAMS.open) === 'open' ? LEGACY_INTENT_PARAMS : null
    if (!names) return
    // The URL is the external source here: a link asked for Coach, so bring it out once.
    openedByLink.current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    open({ conversation: search.get(names.conversation) || undefined, prompt: search.get(names.prompt) || undefined, resource: search.get(names.resource) || undefined, room: search.get(names.room) || undefined })
    const next = new URLSearchParams(search.toString())
    ;[...Object.values(HUB_INTENT_PARAMS), ...Object.values(LEGACY_INTENT_PARAMS)].forEach((key) => next.delete(key))
    window.history.replaceState({}, '', `${pathname}${next.size ? `?${next}` : ''}`)
  }, [open, pathname, search])

  // Once the page has slid back, let it scroll normally again from where it was.
  useEffect(() => {
    if (state === 'open' || frozenY === null) return
    const y = frozenY
    const timer = window.setTimeout(() => { setFrozenY(null); window.requestAnimationFrame(() => window.scrollTo({ top: y })) }, 420)
    return () => window.clearTimeout(timer)
  }, [state, frozenY])

  useHubGestures({ enabled: phone && !focused, state, shellRef, onOpen: open, onTuck: tuck })

  // The page slid aside on a phone is out of reach; keep it out of the focus order too.
  useEffect(() => {
    const page = shellRef.current?.querySelector<HTMLElement>('.learner-page')
    if (!page || !phone || focused || state !== 'open') return
    page.inert = true
    return () => { page.inert = false }
  }, [phone, state, focused])

  // Full screen Coach covers the page beside the sidebar; keep the covered page out of the focus order.
  useEffect(() => {
    if (!full) return
    const pages = [...(shellRef.current?.querySelectorAll<HTMLElement>(FULL_SCREEN_PAGE) ?? [])]
    pages.forEach((page) => { page.inert = true })
    return () => pages.forEach((page) => { page.inert = false })
  }, [full])

  useEffect(() => {
    if (focused || state !== 'open') return
    panelRef.current?.focus({ preventScroll: true })
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      // Esc in full screen goes back to the side panel; in the side panel it puts Coach away.
      if (event.key === 'Escape' && panelRef.current?.contains(document.activeElement)) { event.preventDefault(); if (full) setFullAsked(false); else tuck() }
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [state, tuck, focused, full])

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') { event.preventDefault(); toggle() }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [toggle])

  // The Coach sandbox's "What Coach sees" follows the page (CO-10 R5); a page with no surface of its own is read by its path (CO-13).
  // It carries the page's title too, so the place card and Coach's facts name the page, as a real chat does (UT-87).
  const shownTitle = pageTitle?.title
  useEffect(() => publishSandboxSurface({ ...(currentSurface?.hint ?? { surface: 'unsupported' }), page_path: pathname, page_title: shownTitle || formatAppPageTitle(resolveAppPageTitle(pathname)) }), [currentSurface, pathname, shownTitle])

  useEffect(() => {
    if (!currentSurface) return
    const section = /\/plans(?:\/|$)/.test(pathname) ? tr('lit.hub_shell.goals', 'Goals') : currentSurface.label
    const detail = currentSurface.label === section ? undefined : currentSurface.label
    setPageTitle?.({ path: pathname, section, detail })
    return () => setPageTitle?.(null)
  }, [currentSurface, pathname, setPageTitle])

  // Proposal reviews queue messages back into the editing session; they survive a reload.
  useEffect(() => {
    if (!userId) return
    try {
      const stored = window.sessionStorage.getItem(continuationStorageKey)
      if (stored) {
        const parsed = JSON.parse(stored)
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEditContinuations((Array.isArray(parsed) ? parsed : [parsed]).filter((item) => item?.id && item?.conversationUuid && item?.runUuid && item?.content))
      }
    } catch { /* continuations still run without storage */ }
  }, [continuationStorageKey, userId])
  // eslint-disable-next-line no-unused-vars
  const storeContinuations = useCallback((change: (current: HubEditContinuation[]) => HubEditContinuation[]) => {
    setEditContinuations((current) => {
      const resolved = change(current)
      try {
        if (resolved.length) window.sessionStorage.setItem(continuationStorageKey, JSON.stringify(resolved))
        else window.sessionStorage.removeItem(continuationStorageKey)
      } catch { /* in-memory delivery remains */ }
      return resolved
    })
  }, [continuationStorageKey])
  const enqueueEditContinuation = useCallback((item: HubEditContinuation) => storeContinuations((current) => current.some((existing) => existing.id === item.id) ? current : [...current, item]), [storeContinuations])
  const removeEditContinuation = useCallback((id: string) => storeContinuations((current) => current.filter((item) => item.id !== id)), [storeContinuations])
  const clearEditContinuations = useCallback((runUuid?: string) => storeContinuations((current) => runUuid ? current.filter((item) => item.runUuid !== runUuid) : []), [storeContinuations])

  const beginResize = useCallback((event: ReactPointerEvent<Element>) => {
    event.preventDefault()
    const maximum = () => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, window.innerWidth - PAGE_MIN))
    const move = (moveEvent: PointerEvent) => setWidth(Math.max(MIN_WIDTH, Math.min(maximum(), window.innerWidth - moveEvent.clientX - 12)))
    const finish = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      document.body.classList.remove('hub-resizing')
      const settled = Math.max(MIN_WIDTH, Math.min(maximum(), window.innerWidth - upEvent.clientX - 12))
      setWidth(settled)
      try { window.localStorage.setItem('launchlms:hub-companion-width', String(settled)) } catch { /* optional */ }
    }
    document.body.classList.add('hub-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
  }, [])

  const value = useMemo<HubContextValue>(() => ({
    surface: currentSurface, setSurface, state, open, tuck, toggle, end, fullScreen: full, setFullScreen: canFull ? setFullScreen : undefined, unread, attach, tab, hasThreads: Boolean(threads), openThreads,
    editRun, setEditRun, editOperations, setEditOperations, editReviewItems, setEditReviewItems,
    editContinuations, enqueueEditContinuation, removeEditContinuation, clearEditContinuations,
  }), [currentSurface, state, open, tuck, toggle, end, full, canFull, setFullScreen, unread, attach, tab, threads, openThreads, editRun, editOperations, editReviewItems, editContinuations, enqueueEditContinuation, removeEditContinuation, clearEditContinuations])

  // On a computer Coach is always at the right edge while the tray is closed (CH-20); on a phone the edge is the pull-out strip.
  const showPeek = !focused && !phone && state !== 'open'
  const showEdge = phone ? state === 'edge' && started : showPeek
  const style = { '--hub-width': `${width}px`, '--hub-frozen-y': `${-(frozenY || 0)}px`, '--hub-full-left': `${fullLeft}px` } as CSSProperties
  return <HubContext.Provider value={value}><CoachAvatarProvider set={face?.set?.sides ?? null}><CoachTipsProvider enabled={!focused && !threads}>
    <div ref={shellRef} className={focused ? 'min-h-dvh w-full' : 'hub-shell'} data-hub-state={state} data-hub-edge={showEdge || undefined} data-hub-frozen={frozenY !== null || undefined} data-hub-overlay={overlay || undefined} data-hub-full={full || undefined} style={style}>
      {children}
      {overlay && state === 'open' ? <button type="button" className="hub-scrim" aria-label={tr('coach.hub_shell.back_to_the_page', 'Back to the page')} onClick={tuck} /> : null}
      {!focused && state === 'open' && phone ? <button type="button" data-hub-page-strip className="hub-page-strip" aria-label={tr('coach.hub_shell.back_to_the_page', 'Back to the page')} onClick={tuck} /> : null}
      {showPeek ? <DesktopPeek unread={unread} onOpen={() => open()} onGrip={(event) => { open(); beginResize(event) }} /> : null}
      {!focused && phone && showEdge ? <button type="button" data-hub-edge className="hub-edge" aria-label={unread ? tr('coach.hub_shell.open_coach_new_reply', 'Open Coach, new reply') : tr('coach.hub_shell.open_coach', 'Open Coach')} onClick={() => open()}>
        <span className={`hub-edge-dot ${unread ? 'hub-edge-dot--unread' : ''}`} aria-hidden="true" />
        <Sparkle size={18} weight="fill" className="hub-edge-mark" aria-hidden="true" />
        <span className="hub-edge-grip" aria-hidden="true" />
      </button> : null}
      {!focused && state === 'open' && !phone && !full ? <div role="separator" aria-label={tr('coach.hub_shell.resize_coach', 'Resize Coach')} aria-orientation="vertical" tabIndex={0} className="hub-resizer" onPointerDown={beginResize} onKeyDown={(event) => { const delta = event.key === 'ArrowLeft' ? 24 : event.key === 'ArrowRight' ? -24 : 0; if (!delta) return; event.preventDefault(); setWidth((current) => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, current + delta))) }}><span /></div> : null}
      <section ref={panelRef} tabIndex={-1} className="hub-panel" style={focused ? { display: 'none' } : undefined} aria-label={threads ? (tab === 'threads' ? tr('coach.hub_shell.threads', 'Threads') : tr('coach.hub_shell.coach', 'Coach')) : tr('coach.hub_shell.coach', 'Coach')} aria-hidden={focused || state !== 'open' || undefined} inert={focused || state !== 'open' || undefined}>
        {threads ? <>
          <PanelTabs tab={tab} onTab={(next) => next === 'coach' ? open() : openThreads()} unread={unread} />
          <div className="relative min-h-0 flex-1" hidden={tab !== 'threads'}>{threads({ active: !focused && state === 'open' && tab === 'threads', target: threadTarget, setTarget: setThreadTarget, close: tuck })}</div>
          <div className="relative min-h-0 flex-1" hidden={tab !== 'coach'}>
            <HubConversation orgslug={orgslug} active={!focused && state === 'open' && tab === 'coach'} intent={intent} onIntentConsumed={() => setIntent(null)} endSignal={endSignal} onStartedChange={setStarted} onReply={onReply} />
          </div>
        </> : <HubConversation orgslug={orgslug} active={!focused && state === 'open'} intent={intent} onIntentConsumed={() => setIntent(null)} endSignal={endSignal} onStartedChange={setStarted} onReply={onReply} />}
      </section>
    </div>
  </CoachTipsProvider></CoachAvatarProvider></HubContext.Provider>
}

/** Where full screen Coach starts: just right of the sidebar, followed as the sidebar folds to its rail or opens. */
function useFullScreenLeft(shellRef: RefObject<HTMLDivElement | null>, full: boolean) {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!full) return
    const sidebar = shellRef.current?.querySelector<HTMLElement>(FULL_SCREEN_SIDEBAR)
    const measure = () => setLeft(Math.max(0, Math.round(sidebar?.getBoundingClientRect().right ?? 0)))
    measure()
    if (!sidebar) return
    const observer = new ResizeObserver(measure)
    observer.observe(sidebar)
    window.addEventListener('resize', measure)
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [full, shellRef])
  return left
}

/** The page full screen Coach covers, on the learner side and the admin side. */
const FULL_SCREEN_PAGE = '.org-page-content, .admin-layout-shell > .page-frame'
/** The sidebar on the learner side, then on the admin side. */
const FULL_SCREEN_SIDEBAR = '.org-page-layout > .print\\:hidden > aside, .admin-layout-shell > nav'

/** Coach's spot on a computer: the face at the page's right edge, with a dot when Coach has something new (CH-20, CH-22). */
function DesktopPeek({ unread, onOpen, onGrip }: { unread: boolean; onOpen: () => void; onGrip: (event: ReactPointerEvent<Element>) => void }) { // eslint-disable-line no-unused-vars
  const tips = useCoachTips()
  const fresh = unread || Boolean(tips?.spotTip)
  return <div className="hub-peek"><CoachEdgePeek hasNew={fresh} onOpen={onOpen} onGripPointerDown={onGrip}
    label={fresh ? tr('coach.hub_shell.open_coach_new_reply', 'Open Coach, new reply') : tr('coach.hub_shell.open_coach', 'Open Coach')} /></div>
}

/** Above the panel, for staff: Threads or Coach, one switch. */
function PanelTabs({ tab, onTab, unread }: { tab: HubTab; onTab: (tab: HubTab) => void; unread: boolean }) { // eslint-disable-line no-unused-vars
  const option = (value: HubTab, label: string, icon?: ReactNode) => <button type="button" role="tab" aria-selected={tab === value} onClick={() => onTab(value)}
    className={`relative flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-bold transition-colors ${tab === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
    {icon}{label}{value === 'coach' && unread && tab !== 'coach' ? <span className="absolute right-3 top-1.5 h-1.5 w-1.5 rounded-full bg-[#7cc4ff]" aria-label={tr('coach.hub_shell.new_reply', 'new reply')} /> : null}
  </button>
  return <div role="tablist" aria-label={tr('coach.hub_shell.panel', 'Panel')} className="mx-3 mt-3 flex shrink-0 rounded-full bg-foreground/[0.06] p-1">
    {option('threads', tr('lit.hub_shell.threads', 'Threads'))}{option('coach', tr('lit.hub_shell.coach', 'Coach'), <Sparkle size={13} weight="fill" aria-hidden="true" />)}
  </div>
}
