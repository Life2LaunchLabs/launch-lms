'use client'

import { useState, type ReactNode } from 'react'
import { ActivityOption, ActivityTile, COACH_EMOTES, CoachAskLine, CoachEdgePeek, CoachFace, CoachFollowUpChip, CoachLine, CoachReplyBar, CoachTip, PlanChangeCard, type CoachTipPointer } from '.'

type SpecimenFrame = (props: { title: string; source: string; children: ReactNode }) => ReactNode // eslint-disable-line no-unused-vars

/** Live specimens of the v0.13.0 Coach parts (D-9 to D-15) for the /design-system catalog. */
export default function CoachLibrarySpecimens({ Specimen }: { Specimen: SpecimenFrame }) {
  const [picked, setPicked] = useState('High school')
  const [tiles, setTiles] = useState<string[]>(['Drawing'])
  const [sent, setSent] = useState<string | null>(null)
  const base = 'apps/web/components/Hub/library/'
  return <>
    <Specimen title="Coach face (D-9)" source={`${base}CoachFace.tsx`}>
      <div className="flex flex-wrap items-end gap-5">{COACH_EMOTES.map((emote) => <figure key={emote} className="flex flex-col items-center gap-1.5"><CoachFace emote={emote} size={72} /><figcaption className="text-xs font-semibold capitalize text-muted-foreground">{emote}</figcaption></figure>)}</div>
      <div className="mt-5 flex items-end gap-5">{[22, 30, 44, 64, 120].map((size) => <figure key={size} className="flex flex-col items-center gap-1.5"><CoachFace size={size} /><figcaption className="text-[11px] text-muted-foreground">{size}</figcaption></figure>)}</div>
    </Specimen>
    <Specimen title="Coach line (D-10) and tip (D-11)" source={`${base}CoachLine.tsx · CoachTip.tsx`}>
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex items-start gap-3"><CoachFace size={64} emote="hello" /><CoachLine tail className="max-w-[280px]">Hey! I’m Coach. What should I call you?</CoachLine></div>
        <CoachLine className="max-w-[280px]">Hey! I’m Coach. What should I call you?</CoachLine>
      </div>
      <div className="mt-8 flex flex-wrap gap-8">{(['up', 'down', 'right', 'down-end', 'left'] as CoachTipPointer[]).map((pointer) => <CoachTip key={pointer} pointer={pointer} text="Start here. What you make in this step lands in your portfolio." onMore={() => {}} onDismiss={() => {}} />)}</div>
    </Specimen>
    <Specimen title="Coach edge peek (D-12), follow-up chip (D-13) and reply bar (D-15)" source={`${base}CoachEdgePeek.tsx · CoachFollowUpChip.tsx · CoachReplyBar.tsx`}>
      <div className="flex flex-wrap items-start gap-8">
        <div className="flex gap-6"><CoachEdgePeek label="Open Coach" /><CoachEdgePeek hasNew label="Open Coach, Coach has something for you" /></div>
        <div className="flex flex-wrap gap-2"><CoachFollowUpChip label="Why does this matter?" /><CoachFollowUpChip label="Show me an example" /></div>
        <div className="w-full max-w-[342px]"><CoachReplyBar onSend={setSent} />{sent ? <p className="mt-2 text-xs text-muted-foreground">Sent: {sent}</p> : null}</div>
      </div>
    </Specimen>
    <Specimen title="Activity option and tile (D-14)" source={`${base}ActivityChoice.tsx`}>
      <div className="flex flex-wrap gap-6" data-coach-activity>
        <div role="radiogroup" aria-label="Where are you right now?" className="grid w-full max-w-[342px] gap-2.5">{['High school', 'College', 'Working'].map((label) => <ActivityOption key={label} label={label} selected={picked === label} onSelect={() => setPicked(label)} />)}<ActivityOption label="Taking a break" faded /></div>
        <div className="flex flex-wrap gap-2.5">{['Drawing', 'Music', 'Sports'].map((label) => <ActivityTile key={label} label={label} selected={tiles.includes(label)} onSelect={() => setTiles((current) => current.includes(label) ? current.filter((item) => item !== label) : [...current, label])} />)}</div>
      </div>
    </Specimen>
    <Specimen title="Coach ask line (Coach/Line) and plan change card (D3)" source={`${base}CoachAskLine.tsx · PlanChangeCard.tsx`}>
      <div className="flex flex-wrap items-start gap-6">
        <div className="grid w-full max-w-[342px] gap-1"><CoachAskLine>Ask Coach for more ideas</CoachAskLine><CoachAskLine>Break a goal into steps with Coach</CoachAskLine></div>
        <div className="w-full max-w-[342px]"><PlanChangeCard eyebrow="Add to stage 1" title="List what you’ve done: school, clubs, helping out" onAdd={() => setSent('Added')} onDismiss={() => setSent('Not now')} /></div>
      </div>
    </Specimen>
  </>
}
