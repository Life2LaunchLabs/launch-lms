'use client'

import { useId } from 'react'
import { CoachFace, WhoDecidesRow, type Decider } from '@components/Hub/library'
import type { CoachStyle } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import { fieldBox, SelectField, SidebarHeading } from './fields'

/** Who decides what in a coach activity (CH-84): fixed, so the builder knows what Coach does on its own. */
export const whoDecides = (): { title: string; detail: string; decider: Decider }[] => [
  { title: tr('coach.builder.decides_words', 'The words in the script'), detail: tr('coach.builder.decides_words_detail', 'Said exactly as you wrote them'), decider: 'you' },
  { title: tr('coach.builder.decides_follow_ups', 'Follow-ups and reactions'), detail: tr('coach.builder.decides_follow_ups_detail', 'Short, in its own words'), decider: 'coach' },
  { title: tr('coach.builder.decides_next', 'When to bring the next beat'), detail: tr('coach.builder.decides_next_detail', 'When the last one has landed'), decider: 'coach' },
  { title: tr('coach.builder.decides_back', 'Going back to an earlier beat'), detail: tr('coach.builder.decides_back_detail', 'When they ask, or seem stuck'), decider: 'coach' },
  { title: tr('coach.builder.decides_move_on', 'Moving on from a question'), detail: tr('coach.builder.decides_move_on_detail', 'Done or Continue on the card'), decider: 'learner' },
  { title: tr('coach.builder.decides_fill', 'Filling a card from the chat'), detail: tr('coach.builder.decides_fill_detail', 'The learner confirms on the card'), decider: 'coach' },
  { title: tr('coach.builder.decides_face', 'Coach’s face'), detail: tr('coach.builder.decides_face_detail', 'From the moods you allow'), decider: 'coach' },
]

/** The middle of the Coach tab (CH-84): a brief learners never see, and who decides what. */
export function CoachBrief({ coach, onChange }: { coach: CoachStyle; onChange: (coach: CoachStyle) => void }) { // eslint-disable-line no-unused-vars
  const briefId = useId()
  return <div className="mx-auto flex w-full max-w-[600px] flex-col gap-5">
    <div className="flex items-center gap-3">
      <CoachFace emote="idle" size={52} />
      <div><h2 className="text-[24px] font-bold tracking-[-0.02em]">{tr('coach.builder.coach_tab_title', 'How Coach runs this one')}</h2>
        <p className="text-[15px] text-muted-foreground">{tr('coach.builder.coach_tab_subtitle', 'Coach follows your script. This is what it decides on its own.')}</p></div>
    </div>
    <div className="flex flex-col gap-1.5">
      <label htmlFor={briefId} className="text-[15px] font-semibold">{tr('coach.builder.brief', 'What this activity is for')}</label>
      <textarea id={briefId} value={coach.brief} maxLength={2000} rows={3} onChange={(event) => onChange({ ...coach, brief: event.target.value })}
        placeholder={tr('coach.builder.brief_placeholder', 'What should learners leave with? Learners never see this.')} className={`${fieldBox} resize-y [field-sizing:content] min-h-20`} />
      <p className="text-[13px] text-muted-foreground">{tr('coach.builder.brief_hint', 'Only Coach reads this. Learners never see it.')}</p>
    </div>
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card" role="list" aria-label={tr('coach.builder.who_decides', 'Who decides what')}>
      {whoDecides().map((row) => <div key={row.title} role="listitem"><WhoDecidesRow {...row} /></div>)}
    </div>
  </div>
}

/** The Coach tab's sidebar (CH-84, CH-85): Coach's style, and what it may draw on in this activity. */
export function CoachStyleSidebar({ coach, onChange }: { coach: CoachStyle; onChange: (coach: CoachStyle) => void }) { // eslint-disable-line no-unused-vars
  const draws = coach.draws_on
  const set = (patch: Partial<CoachStyle>) => onChange({ ...coach, ...patch })
  const drawOptions: { key: keyof CoachStyle['draws_on']; label: string }[] = [
    { key: 'name_school', label: tr('coach.builder.draw_name_school', 'Their name and school') },
    { key: 'plan_answers', label: tr('coach.builder.draw_plan_answers', 'Earlier answers in this plan') },
    { key: 'told_before', label: tr('coach.builder.draw_told_before', 'What they’ve told Coach before') },
  ]
  return <div className="flex flex-col gap-6">
    <SidebarHeading>{tr('coach.builder.coach_style', 'Coach’s style')}</SidebarHeading>
    <SelectField label={tr('coach.builder.side_questions', 'Side questions')} value={coach.side_questions} onChange={(side_questions) => set({ side_questions })} options={[
      { value: 'brief_return', label: tr('coach.builder.side_brief', 'Answer briefly, then come back') },
      { value: 'answer_fully', label: tr('coach.builder.side_full', 'Answer fully, then come back') },
      { value: 'later', label: tr('coach.builder.side_later', 'Save them for the end') },
    ]} />
    <SelectField label={tr('coach.builder.cheers', 'Cheers between beats')} value={coach.cheers} onChange={(cheers) => set({ cheers })} options={[
      { value: 'none', label: tr('coach.builder.cheers_none', 'None') },
      { value: 'at_most_one', label: tr('coach.builder.cheers_one', 'At most one') },
      { value: 'often', label: tr('coach.builder.cheers_often', 'Whenever it fits') },
    ]} />
    <SelectField label={tr('coach.builder.quiet', 'If they go quiet')} value={coach.quiet} onChange={(quiet) => set({ quiet })} options={[
      { value: 'nudge_once', label: tr('coach.builder.quiet_nudge', 'Nudge once after a minute') },
      { value: 'wait', label: tr('coach.builder.quiet_wait', 'Wait for them') },
    ]} />
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-[15px] font-semibold tracking-[-0.01em]">{tr('coach.builder.draws_on', 'Coach may draw on')}</legend>
      {drawOptions.map((option) => <label key={option.key} className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={draws[option.key]} onChange={(event) => set({ draws_on: { ...draws, [option.key]: event.target.checked } })} className="size-4 accent-[hsl(var(--brand))]" />
        {option.label}
      </label>)}
    </fieldset>
  </div>
}
