'use client'

import Link from 'next/link'
import { getUriWithOrg } from '@services/config/config'
import { useHub } from '@components/Hub/HubContext'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { cn } from '@/lib/utils'
import type { OrgMenuNavItem } from './OrgMenuLinks'
import { useTranslation } from 'react-i18next'

/**
 * The current destination, in neutral tones: the org's accent stays for actions and progress.
 * The ring sits inside the item so the one-item-wide collapsed sidebar can't clip it.
 */
export const NAV_ACTIVE_CLASS = 'bg-foreground/[0.1] text-foreground ring-2 ring-inset ring-foreground/25'

/** A primary destination, or Coach toggle, in the phone bar or the desktop sidebar. */
export function NavItemControl({ item, orgslug, className, children, dot = false, ...rest }: { item: OrgMenuNavItem; orgslug: string; className: string; children: React.ReactNode; dot?: boolean; 'data-coach-nav-button'?: boolean }) {
  const hub = useHub()
  const { t } = useTranslation()
  if (item.action === 'hub') {
    return <button type="button" onClick={() => hub?.toggle()} aria-label={hub?.unread ? t('nav.coach_new_reply') : t('nav.coach')} aria-pressed={item.active} className={cn('relative', className)} {...rest}>
      {children}
      {hub?.unread && !item.active ? <span className="absolute right-2.5 top-2 h-2.5 w-2.5 rounded-full bg-[#7cc4ff] ring-2 ring-shell" aria-hidden="true" /> : null}
    </button>
  }
  return <Link href={getUriWithOrg(orgslug, item.href || '/')} aria-label={dot ? t(item.dotLabel || 'nav.unread_messages', { label: item.label }) : item.label} aria-current={item.active ? 'page' : undefined} className={cn('relative', className)}>
    {children}
    {dot ? <span className="absolute right-2.5 top-2 h-2.5 w-2.5 rounded-full bg-[#7cc4ff] ring-2 ring-shell" aria-hidden="true" /> : null}
  </Link>
}

/**
 * The phone tab bar. It sits on the outside surface and never moves with the page.
 * Settings and help live behind the settings button on the learner's portfolio;
 * messages and invitations are in Connect, which carries the dot.
 */
export default function OrgMenuMobile({ items, orgslug, hidden }: { items: OrgMenuNavItem[]; orgslug: string; hidden: boolean }) {
  const { t } = useTranslation()
  const coach = items.find((item) => item.action === 'hub')
  return <nav
    data-mobile-tab-bar
    aria-label={t('nav.mobile_navigation')}
    className={cn('fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex justify-center bg-shell px-3 transition-[opacity,transform] duration-300 ease-out md:hidden', hidden ? 'pointer-events-none translate-y-full opacity-0' : 'translate-y-0 opacity-100')}
    style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 0px)' }}
  >
    <div className="pointer-events-auto flex h-16 w-full max-w-screen-sm items-center gap-2">
      <div className="flex flex-1 items-center justify-around gap-1">
        {items.filter((item) => item.action !== 'hub').map((item) => <NavItemControl key={item.href || item.label} item={item} orgslug={orgslug} dot={item.dot} className={cn('flex h-11 w-14 items-center justify-center rounded-2xl transition-colors', item.active ? NAV_ACTIVE_CLASS : 'text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground')}>{item.icon}</NavItemControl>)}
      </div>
      {/* Coach is set apart at the right end and opens over the current page (CH-21). */}
      {coach ? <NavItemControl item={coach} orgslug={orgslug} className={cn('grid size-12 shrink-0 place-items-center rounded-full border border-border bg-background shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-transform active:scale-95', coach.active && 'ring-2 ring-foreground/25')} data-coach-nav-button>
        <CoachFace emote="idle" size={36} />
      </NavItemControl> : null}
    </div>
  </nav>
}
