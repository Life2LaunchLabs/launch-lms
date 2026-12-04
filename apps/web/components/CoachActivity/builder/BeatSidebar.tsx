'use client'

import { ArrowRight, Plus, X } from '@phosphor-icons/react'
import { CoachFace, MomentStyleTile } from '@components/Hub/library'
import { CARD_TYPES, type AskBeat, type MomentBeat, type QuestionCardSpec, type ScriptBeat, type TeachBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import { fieldBox, Segmented, SelectField, SidebarHeading, TextField, ToggleField } from './fields'
import { blankCard, cardTypeLabel, MOMENT_FACES } from './script'

const faceLabel = (face: (typeof MOMENT_FACES)[number]) => ({ cheer: tr('coach.builder.face_cheer', 'Cheering'), idle: tr('coach.builder.face_idle', 'Calm'), talk: tr('coach.builder.face_talk', 'Talking'), curious: tr('coach.builder.face_curious', 'Curious') })[face]

type Change<T> = (beat: T) => void // eslint-disable-line no-unused-vars

function MomentSettings({ beat, onChange }: { beat: MomentBeat; onChange: Change<MomentBeat> }) {
  const set = (patch: Partial<MomentBeat>) => onChange({ ...beat, ...patch })
  return <>
    <Segmented label={tr('coach.builder.moment_kind', 'Kind')} value={beat.moment} onChange={(moment) => set({ moment })}
      options={[{ value: 'start', label: tr('coach.builder.moment_start', 'Start') }, { value: 'celebrate', label: tr('coach.builder.moment_celebrate', 'Celebrate') }, { value: 'end', label: tr('coach.builder.moment_end', 'End') }]} />
    <div className="flex flex-col gap-1.5">
      <span className="text-[15px] font-semibold tracking-[-0.01em]" id="moment-style">{tr('coach.builder.style', 'Style')}</span>
      <div role="radiogroup" aria-labelledby="moment-style" className="grid grid-cols-2 gap-2.5">
        <MomentStyleTile style="plain" selected={beat.style === 'plain'} onSelect={() => set({ style: 'plain' })} />
        <MomentStyleTile style="coach" selected={beat.style === 'coach'} onSelect={() => set({ style: 'coach' })} />
      </div>
    </div>
    <TextField label={tr('coach.builder.moment_title', 'Title')} value={beat.heading} maxLength={120} onChange={(heading) => set({ heading })} />
    <TextField label={tr('coach.builder.coach_says', 'Coach says')} value={beat.says} maxLength={600} multiline onChange={(says) => set({ says })} />
    <TextField label={tr('coach.builder.button', 'Button')} value={beat.button} maxLength={40} onChange={(button) => set({ button })} />
    <div className="flex flex-col gap-1.5">
      <span className="text-[15px] font-semibold tracking-[-0.01em]" id="moment-face">{tr('coach.builder.face', 'Coach’s face')}</span>
      <div role="radiogroup" aria-labelledby="moment-face" className="flex gap-2">
        {MOMENT_FACES.map((face) => <button key={face} type="button" role="radio" aria-checked={beat.face === face} aria-label={faceLabel(face)} onClick={() => set({ face })}
          className={`grid size-12 place-items-center rounded-xl border-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${beat.face === face ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:border-brand/50'}`}>
          <CoachFace emote={face} size={34} />
        </button>)}
      </div>
    </div>
  </>
}

function TeachSettings({ beat, onChange, onPickMedia }: { beat: TeachBeat; onChange: Change<TeachBeat>; onPickMedia: (kind: 'picture' | 'video') => void }) { // eslint-disable-line no-unused-vars
  const set = (patch: Partial<TeachBeat>) => onChange({ ...beat, ...patch })
  const replies = beat.quick_replies
  const setReply = (index: number, patch: Partial<TeachBeat['quick_replies'][number]>) => set({ quick_replies: replies.map((reply, at) => at === index ? { ...reply, ...patch } : reply) })
  return <>
    <div className="flex flex-col gap-2">
      <SidebarHeading>{tr('coach.builder.quick_replies', 'Quick replies')}</SidebarHeading>
      {replies.map((reply, index) => <div key={index} className="flex items-center gap-1.5">
        <input value={reply.label} maxLength={80} onChange={(event) => setReply(index, { label: event.target.value })} aria-label={tr('coach.builder.quick_reply_n', 'Quick reply {{n}}', { n: index + 1 })}
          className="h-9 min-w-0 flex-1 rounded-full border-[1.5px] border-border bg-card px-3 text-[13px] font-semibold text-brand-ink outline-none focus:border-brand" />
        <button type="button" aria-pressed={reply.moves_on} onClick={() => setReply(index, { moves_on: !reply.moves_on })}
          title={tr('coach.builder.moves_on_hint', 'Tapping it brings the next beat')}
          className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-brand ${reply.moves_on ? 'bg-brand-soft text-brand-ink' : 'text-muted-foreground hover:bg-foreground/[0.05]'}`}>
          <ArrowRight size={12} weight="bold" aria-hidden="true" />{tr('coach.builder.moves_on', 'Moves on')}
        </button>
        <button type="button" onClick={() => set({ quick_replies: replies.filter((_, at) => at !== index) })} aria-label={tr('coach.builder.remove_quick_reply', 'Remove {{label}}', { label: reply.label || index + 1 })}
          className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><X size={12} weight="bold" aria-hidden="true" /></button>
      </div>)}
      {replies.length < 4 ? <button type="button" onClick={() => set({ quick_replies: [...replies, { label: '', moves_on: false }] })} className="inline-flex items-center gap-1 self-start px-1 text-[13px] font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"><Plus size={12} weight="bold" aria-hidden="true" />{tr('coach.builder.add', 'Add')}</button> : null}
    </div>
    <TextField label={tr('coach.builder.background', 'Background for questions')} value={beat.background} maxLength={4000} multiline onChange={(background) => set({ background })}
      hint={tr('coach.builder.background_hint', 'Coach uses this to answer. Learners don’t see it.')} />
    <ToggleField label={tr('coach.builder.moves_on_when_lands', 'Coach moves on when it lands')} checked={beat.moves_on_when_lands} onChange={(moves_on_when_lands) => set({ moves_on_when_lands })}
      hint={tr('coach.builder.moves_on_when_lands_hint', 'Or when they tap a quick reply that moves on.')} />
    <div className="flex flex-col gap-2">
      <SidebarHeading>{tr('coach.builder.picture_or_video', 'Picture or video')}</SidebarHeading>
      <div className="flex gap-2">
        <button type="button" onClick={() => onPickMedia('picture')} className={`${fieldBox} text-center font-semibold`}>{beat.media?.kind === 'picture' ? tr('coach.builder.replace_picture', 'Replace picture') : tr('coach.builder.add_picture', 'Add a picture')}</button>
        <button type="button" onClick={() => onPickMedia('video')} className={`${fieldBox} text-center font-semibold`}>{beat.media?.kind === 'video' ? tr('coach.builder.replace_video', 'Replace video') : tr('coach.builder.add_video', 'Add a video')}</button>
      </div>
      {beat.media ? <TextField label={tr('coach.builder.media_alt', 'Describe it for people who can’t see it')} value={beat.media.alt || ''} maxLength={300}
        onChange={(alt) => set({ media: beat.media ? { ...beat.media, alt } : null })} /> : null}
    </div>
  </>
}

function AskSettings({ beat, onChange }: { beat: AskBeat; onChange: Change<AskBeat> }) {
  const card = beat.card
  const set = (patch: Partial<QuestionCardSpec>) => onChange({ ...beat, card: { ...card, ...patch } })
  const picks = card.type === 'pick_one' || card.type === 'pick_some'
  const choices = Math.max(1, card.choices.filter((choice) => choice.trim()).length)
  return <>
    <SidebarHeading>{tr('coach.builder.card', 'Card')}</SidebarHeading>
    <SelectField label={tr('coach.builder.card_type', 'Type')} value={card.type} onChange={(type) => onChange({ ...beat, card: blankCard(type, card) })}
      options={CARD_TYPES.map((type) => ({ value: type, label: cardTypeLabel(type) }))} />
    {card.type === 'pick_some' ? <SelectField label={tr('coach.builder.how_many', 'How many')} value={String(card.max_picks || 0)} onChange={(value) => set({ max_picks: Number(value) || null })}
      options={[{ value: '0', label: tr('coach.builder.any_number', 'Any number') }, ...Array.from({ length: choices }, (_, index) => ({ value: String(index + 1), label: tr('coach.builder.up_to', 'Up to {{count}}', { count: index + 1 }) }))]} /> : null}
    {card.type === 'scale' ? <>
      <SelectField label={tr('coach.builder.scale_steps', 'Steps')} value={String(card.scale?.steps || 5)} onChange={(value) => set({ scale: { ...(card.scale || { low: '', high: '' }), steps: Number(value) } as QuestionCardSpec['scale'] })}
        options={[3, 4, 5, 6, 7, 10].map((steps) => ({ value: String(steps), label: String(steps) }))} />
      <TextField label={tr('coach.builder.scale_low', 'Low end says')} value={card.scale?.low || ''} maxLength={60} onChange={(low) => set({ scale: { ...(card.scale || { steps: 5, high: '' }), low } as QuestionCardSpec['scale'] })} />
      <TextField label={tr('coach.builder.scale_high', 'High end says')} value={card.scale?.high || ''} maxLength={60} onChange={(high) => set({ scale: { ...(card.scale || { steps: 5, low: '' }), high } as QuestionCardSpec['scale'] })} />
      <TextField label={tr('coach.builder.scale_comment', 'Then ask why')} value={card.comment || ''} maxLength={120} placeholder={tr('coach.builder.scale_comment_placeholder', 'Why it feels that way')}
        hint={tr('coach.builder.scale_comment_hint', 'Optional. Their answer can be quoted on the result card.')} onChange={(comment) => set({ comment })} />
    </> : null}
    {card.type === 'own_words' ? <>
      <SelectField label={tr('coach.builder.length', 'Length')} value={card.length} onChange={(length) => set({ length })}
        options={[{ value: 'word', label: tr('coach.builder.length_word', 'A word or two') }, { value: 'sentence', label: tr('coach.builder.length_sentence', 'A sentence or two') }, { value: 'paragraph', label: tr('coach.builder.length_paragraph', 'A few sentences') }]} />
      <Segmented label={tr('coach.builder.card_keeps', 'Card keeps')} value={card.keeps} onChange={(keeps) => set({ keeps })}
        options={[{ value: 'words', label: tr('coach.builder.their_words', 'Their words') }, { value: 'short', label: tr('coach.builder.short_version', 'Short version') }]} />
      <ToggleField label={tr('coach.builder.ask_again', 'Ask once more if it’s not there yet')} hint={tr('coach.builder.ask_again_hint', 'Then moves on with what they said')} checked={card.ask_again} onChange={(ask_again) => set({ ask_again })} />
    </> : <ToggleField label={tr('coach.builder.coach_can_fill', 'Coach can fill it in from the chat')} hint={tr('coach.builder.coach_can_fill_hint', 'The learner confirms on the card')} checked={card.coach_can_fill} onChange={(coach_can_fill) => set({ coach_can_fill })} />}
    {picks ? <ToggleField label={tr('coach.builder.own_options', 'Learners can add their own')} hint={tr('coach.builder.own_options_hint', 'Coach can add one they name')} checked={card.own_options} onChange={(own_options) => set({ own_options })} /> : null}
    <ToggleField label={tr('coach.builder.reacts', 'Coach reacts to the answer')} hint={tr('coach.builder.reacts_hint', 'A short line in its own words')} checked={card.reacts} onChange={(reacts) => set({ reacts })} />
  </>
}

/** The selected beat's settings (CH-72, CH-77, CH-78). */
export default function BeatSidebar({ beat, onChange, onPickMedia }: { beat: ScriptBeat; onChange: Change<ScriptBeat>; onPickMedia: (kind: 'picture' | 'video') => void }) { // eslint-disable-line no-unused-vars
  return <div className="flex flex-col gap-6">
    {beat.kind === 'moment' ? <MomentSettings beat={beat} onChange={onChange} />
      : beat.kind === 'teach' ? <TeachSettings beat={beat} onChange={onChange} onPickMedia={onPickMedia} />
      : <AskSettings beat={beat} onChange={onChange} />}
  </div>
}
