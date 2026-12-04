'use client'

import Link from 'next/link'
import { CoachFollowUpChip } from '@components/Hub/library'
import { getResourceTypePresentation } from '@components/Resources/ResourceTypeVisual'
import { getUriWithOrg } from '@services/config/config'
import type { LookResource } from '@services/coach/activityThread'
import type { ResourceType } from '@services/resources/resources'
import { routePaths } from '@services/routing/paths'
import { tr } from '@/lib/tr'

/** Something Coach showed to look at after an answer (CH-13): the resource's picture, title and kind; it opens its page. */
export function LookCard({ orgslug, resource }: { orgslug: string; resource: LookResource }) {
  const type = (resource.resource_type || 'other') as ResourceType
  const { icon: Icon, color } = getResourceTypePresentation(type)
  const picture = resource.cover_image_url || resource.thumbnail_image
  const kind = [type.replace(/_/g, ' '), resource.provider_name].filter(Boolean).join(' · ')
  return <Link href={getUriWithOrg(orgslug, routePaths.org.resource(resource.resource_uuid))} target="_blank" data-look-card
    className="block overflow-hidden rounded-[20px] border-2 border-border bg-card no-underline transition-colors hover:border-brand/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
    <div className="grid aspect-[16/8] place-items-center bg-brand-soft">
      {picture ? <img src={picture} alt="" className="h-full w-full object-cover" /> : <span className="grid size-14 place-items-center rounded-full text-white" style={{ background: color }} aria-hidden="true"><Icon size={24} /></span>}
    </div>
    <div className="px-4 py-3">
      <p className="text-[17px] font-bold leading-6 text-foreground">{resource.title}</p>
      {kind ? <p className="text-[13px] capitalize text-muted-foreground">{kind}</p> : null}
    </div>
  </Link>
}

/**
 * What comes after Coach's latest line. Coach couldn't answer: Try again or Skip this part (CH-17). A side question's
 * answer: Tell me more, and Back to the activity (CH-14).
 */
export function LineActions({ failed, more, busy, onRetry, onSkip, onMore, onBack }: {
  failed: boolean; more: boolean; busy: boolean; onRetry: () => void; onSkip: () => void; onMore: () => void; onBack: () => void
}) {
  if (failed) return <div className="flex flex-wrap gap-2" role="group" aria-label={tr('coach.activity.coach_couldnt_answer', 'Coach couldn’t answer')}>
    <CoachFollowUpChip label={tr('coach.activity.try_again', 'Try again')} onClick={onRetry} disabled={busy} />
    <CoachFollowUpChip label={tr('coach.activity.skip_this_part', 'Skip this part')} onClick={onSkip} disabled={busy} />
  </div>
  if (!more) return null
  return <div className="flex flex-col items-start gap-2">
    <button type="button" onClick={onMore} disabled={busy} className="ml-14 text-[13px] font-semibold text-brand underline-offset-4 hover:underline disabled:opacity-50">{tr('coach.activity.tell_me_more', 'Tell me more')}</button>
    <CoachFollowUpChip label={tr('coach.activity.back_to_the_activity', 'Back to the activity')} onClick={onBack} disabled={busy} />
  </div>
}
