'use client'

import Link from 'next/link'
import { ArrowRight, CaretRight, Lightbulb, Scales } from '@phosphor-icons/react'
import type { Threshold } from '@services/life/thresholds'
import { CheckInTracker, CoachLine, GoalEntryRow, OptionRow, QuestionRow, SectionHeader, SuggestedQuestionRow, thresholdVars } from '@components/Plans/threshold-parts'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { ordinal, shortDay } from './thresholdModel'

/** What the sections share: opening the explainer, asking Coach, and the read-only view for people the learner shares with (TR-18). */
export interface SectionProps {
  t: Threshold
  readOnly?: boolean
  onExplain: () => void
  onCoach?: () => void
}

const sectionBox = 'grid gap-3'

/** TR-06: check in any day with a mood; past check-ins in date order. */
export function CommunicationSection({ t, readOnly, onExplain, onCoach, onCheckIn, onOpenCheckIn }: SectionProps & { onCheckIn: () => void; onOpenCheckIn: (id: string) => void }) { // eslint-disable-line no-unused-vars
  return <section data-th="" style={thresholdVars('communication')} className="grid gap-3 rounded-[20px] bg-[var(--th-tint)] px-4 py-3.5">
    <SectionHeader section="communication" onExplain={onExplain} />
    <CheckInTracker checkIns={t.check_ins.map((c) => ({ key: c.id, mood: c.mood, date: shortDay(c.on) }))} onCheckIn={readOnly ? undefined : onCheckIn} onOpen={onOpenCheckIn} />
    {!readOnly && onCoach ? <CoachLine onAsk={onCoach}>{tr('plans.threshold.coach.communication', 'Talk about how I feel with Coach')}</CoachLine> : null}
  </section>
}

/** TR-07 to TR-09: the questions to answer before choosing, what the phase is missing, and suggestions. */
export function AnalysisSection({ t, readOnly, onExplain, onCoach, onAdd, onOpenQuestion, onFillPhase, onAddSuggested, phaseTitle }: SectionProps & {
  onAdd: () => void
  onOpenQuestion: (id: string) => void // eslint-disable-line no-unused-vars
  onFillPhase: (key: string) => void // eslint-disable-line no-unused-vars
  onAddSuggested: (text: string) => void // eslint-disable-line no-unused-vars
  phaseTitle: string
}) {
  const fills: Record<string, string> = {
    budget: tr('plans.threshold.fill.budget', 'Fill in my budget'), living: tr('plans.threshold.fill.living', 'Add who I live with'),
    place: tr('plans.threshold.fill.place', 'Add where I live'), activities: tr('plans.threshold.fill.activities', 'Add what I do'),
  }
  const empty = !t.questions.length && !t.from_phase.length
  return <section className={sectionBox}>
    <SectionHeader section="analysis" onExplain={onExplain} onAdd={readOnly ? undefined : onAdd} addLabel={tr('plans.threshold.add_question', 'Add a question')} />
    {empty ? <p className="text-[13px] leading-snug text-muted-foreground">{tr('plans.threshold.analysis_empty', 'What do you need to know before you choose? Write your questions here, or start with a suggestion. Blanks in your {{phase}} will show up too.', { phase: phaseTitle.toLowerCase() })}</p> : null}
    {!empty ? <div className="grid">
      {t.questions.map((q) => <QuestionRow key={q.id} question={q.text} answer={q.answer || null} onOpen={readOnly ? undefined : () => onOpenQuestion(q.id)} />)}
      {t.from_phase.map((ask) => <QuestionRow key={ask.key} question={ask.text} fromPhase={tr('plans.threshold.from_phase', 'From {{phase}} · {{fill}}', { phase: phaseTitle, fill: fills[ask.key] })} onOpen={readOnly ? undefined : () => onFillPhase(ask.key)} />)}
    </div> : null}
    {!readOnly && t.suggested?.length ? <div className="grid gap-1.5" data-th="" style={thresholdVars('analysis')}>
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--th-ink)]"><Lightbulb size={16} weight="duotone" aria-hidden="true" />{tr('plans.threshold.suggested', 'Suggested for you')}</p>
      {t.suggested.map((s) => <SuggestedQuestionRow key={s.key} question={s.text} onAdd={() => onAddSuggested(s.text)} />)}
    </div> : null}
    {!readOnly && onCoach ? <CoachLine onAsk={onCoach}>{tr('plans.threshold.coach.analysis', 'Ask Coach for more ideas')}</CoachLine> : null}
  </section>
}

export interface OptionView { id: string; title: string; color?: string | null; image?: string | null; changes: string; insight?: string | null; rank?: number | null; setAside?: string | null }

/** TR-10: the options in map order, what changes in each and one line from the answers; set-aside ones say why. */
export function SynthesisSection({ options, readOnly, onExplain, onCoach, mapHref, onOpenOption }: Omit<SectionProps, 't'> & { options: OptionView[]; mapHref: string; onOpenOption: (id: string) => void }) { // eslint-disable-line no-unused-vars
  const live = options.filter((o) => !o.setAside), aside = options.filter((o) => o.setAside)
  return <section className={sectionBox}>
    <SectionHeader section="synthesis" onExplain={onExplain} />
    {options.length ? <div className="grid">
      {live.map((o, i) => <OptionRow key={o.id} title={o.title} changes={o.changes} insight={o.insight} rank={live.length > 1 ? ordinal(i + 1) : null} color={o.color} image={o.image} onOpen={readOnly ? undefined : () => onOpenOption(o.id)} />)}
      {aside.map((o) => <OptionRow key={o.id} title={o.title} setAside={o.setAside} color={o.color} image={o.image} onOpen={readOnly ? undefined : () => onOpenOption(o.id)} />)}
    </div> : <p className="text-[13px] leading-snug text-muted-foreground">{tr('plans.threshold.no_options', 'What could come next? Put your options on the map, even ones you’re not sure about.')}</p>}
    {!readOnly ? <Link href={mapHref} className="w-fit text-[13px] font-bold text-brand underline-offset-2 hover:underline">{tr('plans.threshold.edit_on_map', 'Add or change options on my map')}</Link> : null}
    {!readOnly && onCoach ? <CoachLine onAsk={onCoach}>{tr('plans.threshold.coach.synthesis', 'Talk my options through with Coach')}</CoachLine> : null}
  </section>
}

/** TR-11: open the comparison; once chosen, the choice and the backup, and the comparison again. */
export function ValuingSection({ choice, backup, count, readOnly, onExplain, onCoach, compareHref }: Omit<SectionProps, 't'> & { choice?: OptionView | null; backup?: OptionView | null; count: number; compareHref: string }) {
  return <section data-th="" style={thresholdVars('valuing')} className={sectionBox}>
    <SectionHeader section="valuing" onExplain={onExplain} />
    {!choice && !readOnly ? <Link href={compareHref} className="flex items-center gap-3 rounded-[18px] bg-[var(--th-tint)] px-3.5 py-3 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[var(--th)]">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--th)] text-white" aria-hidden="true"><Scales size={22} weight="duotone" /></span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-sm font-bold text-foreground">{tr('plans.threshold.compare', 'Compare my {{count}} options', { count })}</span>
        <span className="text-xs leading-snug text-muted-foreground">{tr('plans.threshold.compare_line', 'Side by side with what matters to me, then choose')}</span>
      </span>
      <ArrowRight size={18} weight="bold" className="shrink-0 text-[var(--th-ink)]" aria-hidden="true" />
    </Link> : null}
    {choice ? <div className="flex items-center gap-3" data-plan="">
      <span className="size-14 shrink-0 rounded-2xl" style={choice.image ? { backgroundImage: `url(${choice.image})`, backgroundSize: 'cover', backgroundPosition: 'center' } : { backgroundImage: 'linear-gradient(135deg,var(--th),var(--th-to))' }} aria-hidden="true" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="w-fit rounded-full bg-[var(--th-tint)] px-2 py-0.5 text-[11px] font-bold text-[var(--th-ink)]">{tr('plans.threshold.my_choice', 'My choice')}</span>
        <span className="text-base font-extrabold leading-snug text-foreground">{choice.title}</span>
        {backup ? <span className="text-xs text-muted-foreground">{tr('plans.threshold.backup', 'Backup: {{title}}', { title: backup.title })}</span> : null}
      </span>
    </div> : null}
    {choice && !readOnly ? <Link href={compareHref} className="w-fit text-[13px] font-bold text-[var(--th-ink)] underline-offset-2 hover:underline">{tr('plans.threshold.compare_again', 'See my compare')}</Link> : null}
    {readOnly && !choice ? <p className="text-[13px] text-muted-foreground">{tr('plans.threshold.not_chosen', 'Not chosen yet.')}</p> : null}
    {!readOnly && onCoach ? <CoachLine onAsk={onCoach}>{tr('plans.threshold.coach.valuing', 'Ask Coach what matters most to me')}</CoachLine> : null}
  </section>
}

export interface GoalView { goal_uuid: string; title: string; done: number; total: number; flagged: boolean }

/** TR-12, TR-13, TR-17: the goals to finish before the move, what waits for the next phase, and flagged goals. */
export function ExecutionSection({ goals, before, waiting, toFill, choiceTitle, readOnly, onExplain, onCoach, onAdd, onOpenGoal, nextHref }: Omit<SectionProps, 't'> & {
  goals: GoalView[]
  /** When the change comes, such as "Jun 2027". */
  before: string
  /** Goals planned for the next phase, which stay inactive until it starts. */
  waiting: number
  /** Next-phase details still to fill in. */
  toFill: number
  choiceTitle?: string | null
  onAdd: () => void
  onOpenGoal: (goalUuid: string) => void // eslint-disable-line no-unused-vars
  nextHref?: string | null
}) {
  const nextLines = [
    waiting ? tr('plans.threshold.waiting', '{{count}} goals waiting for {{title}}', { count: waiting, title: choiceTitle || '' }) : null,
    toFill ? tr('plans.threshold.to_fill', '{{count}} details of {{title}} to fill in', { count: toFill, title: choiceTitle || '' }) : null,
  ].filter(Boolean) as string[]
  return <section className={sectionBox}>
    <SectionHeader section="execution" onExplain={onExplain} onAdd={readOnly ? undefined : onAdd} addLabel={tr('plans.threshold.add_goal', 'Add a goal')} />
    <p className="text-xs font-semibold text-muted-foreground">{before ? tr('plans.threshold.goals_before', 'Goals to finish before {{when}}', { when: before }) : tr('plans.threshold.goals_before_move', 'Goals to finish before the move')}</p>
    {goals.length ? <div className="grid">
      {goals.map((g) => <GoalEntryRow key={g.goal_uuid} title={g.title} done={g.done} total={g.total} flag={g.flagged ? tr('plans.threshold.flagged', 'Added for another option. Does it still fit?') : null} onOpen={() => onOpenGoal(g.goal_uuid)} />)}
    </div> : <p className="text-[13px] leading-snug text-muted-foreground">{readOnly
      ? tr('plans.threshold.goals_private', 'Their goals for the move are only theirs to see.')
      : tr('plans.threshold.no_goals', 'What do you need to get done before the move? Add a goal, or start from a suggestion.')}</p>}
    {nextLines.length && nextHref && !readOnly ? <Link href={nextHref} className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground">
      <span className="min-w-0 flex-1">{nextLines.join(' · ')}</span><CaretRight size={18} aria-hidden="true" />
    </Link> : null}
    {!readOnly && onCoach ? <CoachLine onAsk={onCoach}>{tr('plans.threshold.coach.execution', 'Break a goal into steps with Coach')}</CoachLine> : null}
  </section>
}

/** TR-14: after the celebration, a prompt to look back on what helped. */
export function LookingBack({ text, readOnly, onOpen }: { text: string; readOnly?: boolean; onOpen: () => void }) {
  const body = <>
    <span className="text-sm font-bold text-foreground">{tr('plans.threshold.look_back', 'Looking back, what helped most?')}</span>
    <span className={cn('text-[13px]', text ? 'text-foreground' : 'text-muted-foreground')}>{text || tr('plans.threshold.look_back_hint', 'A few words for future you')}</span>
  </>
  return readOnly ? <div className="grid gap-1 rounded-[18px] bg-muted px-4 py-3.5">{body}</div>
    : <button type="button" onClick={onOpen} className="grid gap-1 rounded-[18px] bg-muted px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-brand">{body}</button>
}
