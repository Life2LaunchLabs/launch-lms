'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useState, type ReactNode } from 'react'
import { CardGallery, type GalleryCard } from '@components/Hub/library'
import type { AnswerValue, AskBeat, CoachScript } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import PreviewCard from '../builder/PreviewCard'
import type { GalleryEntry } from './threadModel'

/** A card the host draws itself (Welcome's phase and plan cards): `live` when it's being changed. */
export type HostCardArgs = { beatId: string; live: boolean; value: unknown; onKeep: (value: unknown) => Promise<void> } // eslint-disable-line no-unused-vars
export type RenderHostCard = (args: HostCardArgs) => ReactNode // eslint-disable-line no-unused-vars

/**
 * Your cards (CH-88): opens on the latest card and swipes back through earlier ones, each with the Coach message
 * that came with it. An answered question offers Change, which opens the card to answer again; its Done brings the
 * card down to the end of the thread marked Updated (CH-91).
 */
export default function ThreadGallery({ open, onOpenChange, entries, script, answers, canChange, onChanged, onPicture, renderCard }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  entries: GalleryEntry[]
  script: CoachScript
  answers: Record<string, AnswerValue>
  /** Whether this card can be changed now: during play, a question already answered. */
  canChange: (beatId: string) => boolean // eslint-disable-line no-unused-vars
  onChanged: (beatId: string, value: AnswerValue | undefined, comment: string | undefined) => Promise<void> // eslint-disable-line no-unused-vars
  onPicture?: (file: File) => Promise<string> // eslint-disable-line no-unused-vars
  renderCard?: RenderHostCard
}) {
  const [index, setIndex] = useState(0)
  const [changing, setChanging] = useState<{ beatId: string; value: AnswerValue | undefined; comment?: string } | null>(null)
  const beats = Object.fromEntries(script.beats.map((beat) => [beat.id, beat]))
  const close = (next: boolean) => { if (!next) setChanging(null); setIndex(0); onOpenChange(next) }
  const cards: GalleryCard[] = entries.map((entry) => {
    const beat = beats[entry.beatId]
    if (entry.kind === 'media') {
      const media = beat?.kind === 'teach' ? beat.media : null
      return { id: entry.beatId, coachLine: entry.coachLine, emote: entry.face, content: media?.kind === 'picture'
        ? <img src={media.url} alt={media.alt || ''} className="w-full rounded-[14px] object-cover" />
        : media ? <video src={media.url} controls className="w-full rounded-[14px]" /> : null }
    }
    const ask = beat as AskBeat
    const editing = changing?.beatId === entry.beatId
    if ((ask?.card?.type as string) === 'host' && renderCard) {
      return { id: entry.beatId, coachLine: entry.coachLine, emote: entry.face,
        content: renderCard({ beatId: entry.beatId, live: editing, value: answers[entry.beatId], onKeep: (value) => onChanged(entry.beatId, value as AnswerValue, undefined).then(() => close(false)) }),
        onChange: !editing && canChange(entry.beatId) ? () => setChanging({ beatId: entry.beatId, value: answers[entry.beatId] }) : undefined }
    }
    const commentKey = `${entry.beatId}:comment`
    const comment = editing ? changing?.comment : typeof answers[commentKey] === 'string' ? answers[commentKey] as string : undefined
    return {
      id: entry.beatId, coachLine: entry.coachLine, emote: entry.face,
      content: <PreviewCard beat={ask} live={editing} value={editing ? changing?.value : answers[entry.beatId]} comment={comment} onPicture={onPicture}
        onAnswer={(value) => setChanging((current) => current && { ...current, value })} onComment={(text) => setChanging((current) => current && { ...current, comment: text })}
        onDone={() => { const done = changing; if (done) void onChanged(done.beatId, done.value, done.comment).then(() => close(false)) }} />,
      onChange: !editing && canChange(entry.beatId) ? () => setChanging({ beatId: entry.beatId, value: answers[entry.beatId], comment: typeof answers[commentKey] === 'string' ? answers[commentKey] as string : undefined }) : undefined,
    }
  })
  return <DialogPrimitive.Root open={open} onOpenChange={close}>
    <DialogPrimitive.Portal>
      {/* The thread behind stays out of the way: a nearly solid, blurred scrim (Henry, 2026-12-08). */}
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl" />
      <DialogPrimitive.Content className="fixed inset-0 z-50 overflow-y-auto pb-8 pt-4 outline-none scrollbar-subtle md:pt-10" data-thread-gallery data-coach-activity>
        <DialogPrimitive.Title className="sr-only">{tr('coach.activity.your_cards', 'Your cards')}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="sr-only">{tr('coach.activity.gallery_description', 'Every card so far, newest first.')}</DialogPrimitive.Description>
        <div className="mx-auto w-full max-w-[560px]"><CardGallery cards={cards} index={Math.min(index, Math.max(0, cards.length - 1))} onIndexChange={(next) => { setChanging(null); setIndex(next) }} onClose={() => close(false)} /></div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
}
