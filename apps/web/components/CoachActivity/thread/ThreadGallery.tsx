'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useState } from 'react'
import { CardGallery, type GalleryCard } from '@components/Hub/library'
import type { AnswerValue, AskBeat, CoachScript } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import PreviewCard from '../builder/PreviewCard'
import type { GalleryEntry } from './threadModel'

/**
 * Your cards (CH-88): opens on the latest card and swipes back through earlier ones, each with the Coach message
 * that came with it. An answered question offers Change, which opens the card to answer again; its Done brings the
 * card down to the end of the thread marked Updated (CH-91).
 */
export default function ThreadGallery({ open, onOpenChange, entries, script, answers, canChange, onChanged, onPicture }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  entries: GalleryEntry[]
  script: CoachScript
  answers: Record<string, AnswerValue>
  /** Whether this card can be changed now: during play, a question already answered. */
  canChange: (beatId: string) => boolean // eslint-disable-line no-unused-vars
  onChanged: (beatId: string, value: AnswerValue | undefined, comment: string | undefined) => Promise<void> // eslint-disable-line no-unused-vars
  onPicture?: (file: File) => Promise<string> // eslint-disable-line no-unused-vars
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
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45" />
      <DialogPrimitive.Content className="fixed inset-0 z-50 overflow-y-auto bg-background pb-8 pt-4 outline-none md:inset-x-[max(1rem,calc(50vw-240px))] md:inset-y-10 md:rounded-[28px]" data-thread-gallery>
        <DialogPrimitive.Title className="sr-only">{tr('coach.activity.your_cards', 'Your cards')}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="sr-only">{tr('coach.activity.gallery_description', 'Every card so far, newest first.')}</DialogPrimitive.Description>
        <CardGallery cards={cards} index={Math.min(index, Math.max(0, cards.length - 1))} onIndexChange={(next) => { setChanging(null); setIndex(next) }} onClose={() => close(false)} />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
}
