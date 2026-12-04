'use client'

import { useState, type ReactNode } from 'react'
import { AnswerRow, BeatRow, CardGallery, Gauge, GalleryButton, MomentStyleTile, QuestionCard, QuestionChip, ResultLookPicker, WhoDecidesRow, type MomentStyle, type ResultLook } from '.'

type SpecimenFrame = (props: { title: string; source: string; children: ReactNode }) => ReactNode // eslint-disable-line no-unused-vars

const CHIPS = ['Friends', 'Music', 'The future', 'Games', 'Family', 'My dog']

/** Live specimens of the v0.13.0 coach activity parts (D-20 to D-26, D-31, D-32) for the /design-system catalog. */
export default function CoachActivitySpecimens({ Specimen }: { Specimen: SpecimenFrame }) {
  const [beat, setBeat] = useState('Your inner world')
  const [look, setLook] = useState<ResultLook>('gauge')
  const [style, setStyle] = useState<MomentStyle>('coach')
  const [chips, setChips] = useState(['Friends', 'The future'])
  const [card, setCard] = useState(0)
  const base = 'apps/web/components/Hub/library/'
  const toggle = (label: string) => setChips((current) => current.includes(label) ? current.filter((item) => item !== label) : [...current, label])
  return <>
    <Specimen title="Beat row (D-20), answer row (D-21) and who decides (D-22)" source={`${base}ActivityBuilderParts.tsx`}>
      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-1">{([['moment', 'Start'], ['teach', 'Your inner world'], ['ask', 'What do you think about most?'], ['ask', 'Which matters most, and why?']] as const).map(([kind, title]) => <BeatRow key={title} kind={kind} title={title} selected={beat === title} onSelect={() => setBeat(title)} />)}</div>
        <div className="space-y-1"><AnswerRow question="What do you think about most?" answerType="Pick some" onCard /><AnswerRow question="How does the future feel?" answerType="Scale 1–5" onCard /><AnswerRow question="Who could you talk to?" answerType="Pick some" onDragStart={() => {}} /></div>
        <div className="divide-y divide-border rounded-2xl border border-border bg-card"><WhoDecidesRow title="The words in the script" detail="Said exactly as you wrote them" decider="you" /><WhoDecidesRow title="Follow-ups and reactions" detail="Short, in its own words" decider="coach" /><WhoDecidesRow title="Going back to an earlier beat" decider="either" /><WhoDecidesRow title="Moving on from a question" detail="Done or Continue on the card" decider="learner" /></div>
      </div>
    </Specimen>
    <Specimen title="Question card (D-23)" source={`${base}ActivityThreadParts.tsx`}>
      <div className="grid gap-5 md:grid-cols-2">
        <QuestionCard label="Pick up to 3" state="filled" doneLabel={`Done · ${chips.length} picked`} onDone={() => {}}>
          <div className="flex flex-wrap gap-2">{CHIPS.map((label) => <QuestionChip key={label} label={label} selected={chips.includes(label)} suggested={label === 'My dog'} onToggle={() => toggle(label)} />)}</div>
        </QuestionCard>
        <QuestionCard label="Answer in your own words" state="own_words" quote="I want to be someone my friends can count on, even when stuff is hard" onEdit={() => {}} onDone={() => {}} />
        <QuestionCard label="Pick one" state="unanswered" doneLabel="Continue" onDone={() => {}} doneDisabled>
          <div className="flex flex-wrap gap-2"><QuestionChip label="Excited" /><QuestionChip label="Nervous" /><QuestionChip label="Both" /></div>
        </QuestionCard>
        <QuestionCard label="How does the future feel?" state="updated" onDone={() => {}}><Gauge value={4} max={5} /></QuestionCard>
      </div>
    </Specimen>
    <Specimen title="Look picker (D-24), gauge (D-25) and moment style (D-32)" source={`${base}ActivityBuilderParts.tsx · ActivityThreadParts.tsx`}>
      <div className="flex flex-wrap items-start gap-8">
        <div className="w-[260px]"><ResultLookPicker fits={['gauge', 'number', 'bars']} value={look} onChange={setLook} /></div>
        <div className="flex items-end gap-6"><Gauge value={4} max={5} /><Gauge value={1} max={5} size={80} /></div>
        <div role="radiogroup" aria-label="Style" className="grid w-[260px] grid-cols-2 gap-2.5"><MomentStyleTile style="plain" selected={style === 'plain'} onSelect={() => setStyle('plain')} /><MomentStyleTile style="coach" selected={style === 'coach'} onSelect={() => setStyle('coach')} /></div>
      </div>
    </Specimen>
    <Specimen title="Gallery button (D-26) and card gallery (D-31)" source={`${base}ActivityThreadParts.tsx`}>
      <div className="flex flex-wrap items-start gap-10">
        <div className="flex gap-4"><GalleryButton count={1} thumb="picture" /><GalleryButton count={2} /><GalleryButton count={4} /><GalleryButton count={4} thumb="picture" /></div>
        <div className="w-full max-w-[390px] rounded-3xl bg-shell py-4">
          <CardGallery index={card} onIndexChange={setCard} onClose={() => {}} cards={[
            { id: 'future', coachLine: 'How does the future feel?', emote: 'curious', content: <Gauge value={4} max={5} />, onChange: () => {} },
            { id: 'mind', coachLine: 'When no one’s around, what do you think about most?', emote: 'curious', content: <div className="flex flex-wrap gap-2">{['Friends', 'The future', 'My dog'].map((label) => <QuestionChip key={label} label={label} selected />)}</div>, onChange: () => {} },
            { id: 'teach', coachLine: 'Quick idea first. Your inner world is everything going on inside you.', content: <div className="h-24 rounded-xl bg-brand-soft" /> },
          ]} />
        </div>
      </div>
    </Specimen>
  </>
}
