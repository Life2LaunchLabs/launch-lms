'use client'

import useSWR from 'swr'
import { Compass, GraduationCap, Hammer, Route, Sparkles } from 'lucide-react'
import type { ComponentType } from 'react'
import { getAPIUrl } from '@services/config/config'
import { useOrg } from '@components/Contexts/OrgContext'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { fallbackLaunchCards, hubLaunchCardsPath, isStaffInOrg, usableLaunchCards, type HubLaunchCard } from '@services/hub/launchCards'
import { swrFetcher } from '@services/utils/ts/requests'

import { tr } from '@/lib/tr'
// Cards are plain text from the platform; icons are decoration chosen by position.
const ICONS: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>[] = [Compass, Route, Hammer, GraduationCap, Sparkles]

export default function HubLaunchCards({
  token,
  disabled,
  onPick,
}: {
  token?: string
  disabled: boolean
  // eslint-disable-next-line no-unused-vars
  onPick: (_message: string) => void
}) {
  const org = useOrg() as any
  const session = useLHSession() as any
  const orgId: number | undefined = org?.id
  const { data, error } = useSWR<HubLaunchCard[]>(token ? `${getAPIUrl()}${hubLaunchCardsPath(orgId)}` : null, (url: string) => swrFetcher(url, token))
  const loaded = usableLaunchCards(data)
  // Staff and admins of this org get their own starters; the fallback follows the same rule.
  const cards = loaded.length > 0 ? loaded : fallbackLaunchCards(isStaffInOrg(session?.data?.roles, orgId) ? 'staff' : 'learner')
  // Hold the cards' room until the platform's starters arrive, so the fallback ones don't show and then swap out (FEED-697).
  const loading = Boolean(token) && data === undefined && !error

  return (
    <section aria-label={tr('coach.hub_launch_cards.ways_to_get_started', 'Ways to get started')} className="pb-1">
      <div className="mb-3 flex items-center gap-2 px-2">
        <Sparkles className="size-4 text-primary" aria-hidden />
        <h2 className="text-sm font-medium text-foreground">{tr('coach.hub_launch_cards.where_do_you_want_to', 'Where do you want to start?')}</h2>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {loading ? Array.from({ length: 4 }, (_, index) => <li key={index} aria-hidden="true" className="h-[76px] animate-pulse rounded-2xl bg-muted" />) : cards.map(({ label, hint, first_message: firstMessage }, index) => {
          const Icon = ICONS[index % ICONS.length]
          return (
          <li key={`${index}:${label}`}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(firstMessage)}
              className="group flex h-full w-full items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{label}</span>
                {hint ? <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{hint}</span> : null}
              </span>
            </button>
          </li>
          )
        })}
      </ul>
    </section>
  )
}
