'use client'

import { CaretLeft } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { CoachFace, GalleryButton, type CoachEmote } from '@components/Hub/library'
import { tr } from '@/lib/tr'

const push = 'h-12 w-full rounded-[16px] border-2 border-b-[5px] text-[13px] font-extrabold uppercase tracking-[0.08em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

/**
 * The end of a coach activity with its result (CH-89): Coach, the heading, the result card and the gallery button.
 * `ended` is the end Moment as the activity finishes; `reopened` is the same result opened again later, which offers
 * Do it again and never the thread.
 */
export default function ResultMoment({ mode, heading, face = 'cheer', card, galleryCount = 0, onGallery, button, onButton, onBack, madeOn, className = '' }: {
  mode: 'ended' | 'reopened'
  heading: string
  face?: CoachEmote
  card: ReactNode
  galleryCount?: number
  onGallery?: () => void
  button?: string
  onButton?: () => void
  onBack?: () => void
  madeOn?: string
  className?: string
}) {
  const note = mode === 'ended'
    ? tr('coach.result.ended_note', 'Staff who work with you can see it. Open it again any time from your plan.')
    : madeOn ? tr('coach.result.reopened_note', 'Made {{date}}. Doing it again starts a fresh chat; this card stays until the new one is ready.', { date: madeOn })
      : tr('coach.result.reopened_note_undated', 'Doing it again starts a fresh chat; this card stays until the new one is ready.')
  return <div className={`flex h-full flex-col bg-background ${className}`} data-result-moment={mode}>
    <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-4">
      <div className="relative flex min-h-[54px] items-start justify-center">
        {mode === 'reopened' && onBack ? <button type="button" onClick={onBack} aria-label={tr('coach.result.back', 'Back')} className="absolute left-0 top-2 grid size-10 place-items-center rounded-full hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><CaretLeft size={22} weight="bold" aria-hidden="true" /></button> : null}
        <span className="pt-4"><CoachFace emote={face} size={88} /></span>
        {galleryCount ? <span className="absolute right-0 top-0"><GalleryButton count={galleryCount} onOpen={onGallery} /></span> : null}
      </div>
      <h2 className="mb-4 mt-3 text-center text-[24px] font-bold leading-[30px] tracking-[-0.02em] [word-break:break-word]">{heading}</h2>
      {card}
      <p className="mt-4 text-[13px] leading-[18px] text-muted-foreground">{note}</p>
    </div>
    <div className="px-6 pb-6 pt-2">
      {mode === 'ended'
        ? <button type="button" onClick={onButton} className={`${push} border-brand border-b-[color:color-mix(in_srgb,hsl(var(--brand))_70%,black)] bg-brand text-white`}>{button || tr('coach.result.done', 'Done')}</button>
        : <button type="button" onClick={onButton} className={`${push} border-border bg-card text-foreground`}>{button || tr('coach.result.do_it_again', 'Do it again')}</button>}
    </div>
  </div>
}
