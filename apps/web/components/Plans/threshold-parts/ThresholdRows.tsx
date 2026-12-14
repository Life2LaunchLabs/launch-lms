'use client'

import type { CSSProperties, ElementType, ReactNode } from 'react'
import { CaretRight, Check, Flag, Plus, Sparkle, XCircle } from '@phosphor-icons/react'
import { planVars } from '@components/Goals/planColors'
import { CoachAskLine } from '@components/Hub/library/CoachAskLine'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { moodLabel, thresholdVars, type Mood } from './sections'

const MOOD_COLOR: Record<Mood, string> = { worried: '#E85A4F', unsure: '#F08A52', okay: '#E9B23A', hopeful: '#7CC46A', excited: '#2FAE7A' }
// The mouth from a frown to a wide smile.
const MOUTH: Record<Mood, string> = { worried: 'M10 21q5-4 10 0', unsure: 'M10 19.5h10', okay: 'M10 18.5q5 2.5 10 0', hopeful: 'M9.5 18q5.5 5 11 0', excited: 'M9 17.5q6 7 12 0z' }

/** A check-in's mood as a face (TR-06). */
export function MoodFace({ mood, size = 30, className }: { mood: Mood; size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 30 30" role="img" aria-label={moodLabel(mood)} className={className}>
    <circle cx="15" cy="15" r="15" fill={MOOD_COLOR[mood]} />
    <circle cx="10.5" cy="12" r="1.8" fill="#fff" /><circle cx="19.5" cy="12" r="1.8" fill="#fff" />
    <path d={MOUTH[mood]} stroke="#fff" strokeWidth="2" strokeLinecap="round" fill={mood === 'excited' ? '#fff' : 'none'} />
  </svg>
}

export type CheckInMark = { key: string; mood: Mood; /** Short date, such as "Nov 18" or "Today". */ date: string }

/**
 * D-36 Check-in tracker: past check-ins as mood faces with their dates in one row, oldest first, plus Check in.
 * Only the newest ones that fit are shown (``limit``).
 */
export function CheckInTracker({ checkIns, onCheckIn, onOpen, limit = 6, className }: {
  checkIns: CheckInMark[]
  onCheckIn?: () => void
  /** Opens one check-in (its note). */
  onOpen?: (key: string) => void // eslint-disable-line no-unused-vars
  limit?: number
  className?: string
}) {
  const shown = checkIns.slice(-limit)
  return <div data-th="" style={thresholdVars('communication')} className={cn('flex items-center gap-1.5', className)}>
    <ol className="flex min-w-0 flex-1 items-start gap-1.5" aria-label={tr('plans.threshold.check_ins', 'Your check-ins')}>
      {shown.length ? shown.map((item) => {
        const face = <><MoodFace mood={item.mood} /><span className="whitespace-nowrap text-[10px] font-medium text-muted-foreground">{item.date}</span></>
        return <li key={item.key} className="flex min-w-0 max-w-[48px] flex-1 flex-col items-center gap-1">
          {onOpen ? <button type="button" onClick={() => onOpen(item.key)} className="flex flex-col items-center gap-1 rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--th)]" aria-label={`${item.date}, ${moodLabel(item.mood)}`}>{face}</button> : face}
        </li>
      }) : <li className="text-[13px] leading-snug text-muted-foreground">{onCheckIn ? tr('plans.threshold.no_check_ins', 'How do you feel about what’s coming? Check in to start.') : tr('plans.threshold.no_check_ins_yet', 'No check-ins yet.')}</li>}
    </ol>
    {onCheckIn ? <button type="button" onClick={onCheckIn} className="shrink-0 rounded-full bg-[var(--th)] px-3.5 py-[9px] text-[13px] font-bold text-white transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--th)]">{tr('plans.threshold.check_in', 'Check in')}</button> : null}
  </div>
}

const ROW = 'flex w-full items-center gap-3 border-b border-border/70 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--th)]'

/**
 * D-37 Question row: answered (a check in the Analysis color, with the answer) or open (an empty ring). A question
 * the current phase is missing carries a from-the-phase mark that says how to answer it (TR-08).
 */
export function QuestionRow({ question, answer, fromPhase, onOpen, className }: {
  question: string
  answer?: string | null
  /** For a question from the phase: what fills it in, such as "From senior year · Fill in my budget". */
  fromPhase?: string | null
  onOpen?: () => void
  className?: string
}) {
  const answered = Boolean(answer)
  // Without onOpen (someone else's threshold, read-only) the row is plain text: nothing that looks tappable.
  const Tag: ElementType = onOpen ? 'button' : 'div'
  return <Tag {...(onOpen ? { type: 'button', onClick: onOpen } : { role: 'group' })} data-th="" style={thresholdVars('analysis')} className={cn(ROW, className)}
    aria-label={answered ? tr('plans.threshold.question_answered', '{{question}}, answered: {{answer}}', { question, answer }) : tr('plans.threshold.question_open', '{{question}}, not answered yet', { question })}>
    {answered
      ? <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-[var(--th)] text-white" aria-hidden="true"><Check size={12} weight="bold" /></span>
      : <span className="size-[22px] shrink-0 rounded-full border-2 border-border bg-card" aria-hidden="true" />}
    <span className="grid min-w-0 flex-1 gap-px" aria-hidden="true">
      <span className="text-sm font-semibold leading-snug text-foreground">{question}</span>
      {answered ? <span className="truncate text-xs text-muted-foreground">{answer}</span> : null}
      {!answered && fromPhase ? <span className="w-fit rounded-[10px] bg-[var(--th-tint)] px-2 py-[3px] text-[11px] font-semibold text-[var(--th-ink)]">{fromPhase}</span> : null}
    </span>
    {onOpen ? <CaretRight size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
  </Tag>
}

/** D-37 Suggested question row: a question the learner might not think to ask, added in one step (TR-09). */
export function SuggestedQuestionRow({ question, onAdd, className }: { question: string; onAdd?: () => void; className?: string }) {
  return <button type="button" onClick={onAdd} data-th="" style={thresholdVars('analysis')}
    className={cn('flex w-full items-center gap-2.5 rounded-[14px] bg-[var(--th-tint)] py-2 pl-3 pr-2 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--th)_20%,hsl(var(--card)))] focus-visible:outline-2 focus-visible:outline-[var(--th)]', className)}
    aria-label={tr('plans.threshold.add_question', 'Add the question: {{question}}', { question })}>
    <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-foreground" aria-hidden="true">{question}</span>
    <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-[var(--th)] text-white" aria-hidden="true"><Plus size={14} weight="bold" /></span>
  </button>
}

/**
 * D-38 Option row: a picture, the option, what changes in a few words and one line from the learner's answers
 * that bears on it (TR-10). An option set aside is faded and crossed out, and shows why.
 */
export function OptionRow({ title, changes, insight, rank, color, image, setAside, onOpen, className }: {
  title: string
  /** What changes, in a few words. */
  changes?: string | null
  /** One line from the learner's answers. */
  insight?: string | null
  /** Its place in the learner's ranking, such as "1st". */
  rank?: string | null
  /** The option's plan color, for its picture when it has no photo. */
  color?: string | null
  image?: string | null
  /** Why it was set aside. */
  setAside?: string | null
  onOpen?: () => void
  className?: string
}) {
  const Tag: ElementType = onOpen ? 'button' : 'div'
  const picture: CSSProperties = image ? { backgroundImage: `url(${image})`, backgroundSize: 'cover', backgroundPosition: 'center' } : { backgroundImage: setAside ? 'linear-gradient(135deg,#cdcdd2,#a5a5af)' : 'linear-gradient(135deg,var(--plan-face),var(--plan-edge))' }
  return <Tag {...(onOpen ? { type: 'button', onClick: onOpen } : {})} data-th="" data-plan="" style={{ ...thresholdVars('synthesis'), ...planVars(color) }}
    className={cn('flex w-full items-center gap-3 py-2.5 text-left', setAside ? 'opacity-60' : 'border-b border-border/70', onOpen && 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--th)]', className)}>
    <span className="size-11 shrink-0 rounded-xl" style={picture} aria-hidden="true" />
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className={cn('text-sm font-bold leading-snug text-foreground', setAside && 'line-through')}>{title}</span>
      {!setAside && changes ? <span className="text-xs leading-snug text-muted-foreground">{changes}</span> : null}
      {setAside
        ? <span className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"><XCircle size={16} weight="fill" aria-hidden="true" />{setAside}</span>
        : insight ? <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--th-ink)]"><Sparkle size={16} weight="fill" aria-hidden="true" />{insight}</span> : null}
    </span>
    {rank && !setAside ? <span className="shrink-0 text-xs font-bold text-muted-foreground">{rank}</span> : null}
  </Tag>
}

/**
 * D-39 Goal entry row: a goal to finish before the move, with its step progress and an arrow into it (TR-12).
 * ``flag`` says why it may no longer fit after the choice changed (TR-17).
 */
export function GoalEntryRow({ title, icon: Icon = Flag, done, total, flag, onOpen, className }: {
  title: string
  icon?: ElementType
  done: number
  total: number
  flag?: string | null
  onOpen?: () => void
  className?: string
}) {
  const finished = total > 0 && done >= total
  const share = total ? Math.min(100, Math.round((done / total) * 100)) : 0
  const status = finished ? tr('plans.threshold.goal_done', 'Done') : tr('plans.threshold.goal_steps', '{{done}} of {{total}} steps', { done, total })
  const Tag: ElementType = onOpen ? 'button' : 'div'
  return <Tag {...(onOpen ? { type: 'button', onClick: onOpen } : { role: 'group' })} data-th="" style={thresholdVars('execution')} className={cn(ROW, className)} aria-label={`${title}, ${status}${flag ? `, ${flag}` : ''}`}>
    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--th-tint)] text-[var(--th-ink)]" aria-hidden="true"><Icon size={20} weight="duotone" /></span>
    <span className="grid min-w-0 flex-1 gap-1" aria-hidden="true">
      <span className="text-sm font-semibold leading-snug text-foreground">{title}</span>
      <span className="flex items-center gap-2">
        <span className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full', finished ? 'bg-good' : 'bg-[var(--th)]')} style={{ width: `${share}%` }} /></span>
        <span className={cn('whitespace-nowrap text-[11px] font-semibold', finished ? 'text-good' : 'text-muted-foreground')}>{status}</span>
      </span>
      {flag ? <span className="text-[11px] font-semibold text-late">{flag}</span> : null}
    </span>
    {onOpen ? <CaretRight size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
  </Tag>
}

/** A Coach line at the end of a section: one short prompt about the section's job (TR-15), in Coach's acorn style (DEV-356). */
export function CoachLine({ children, onAsk, face }: { children: ReactNode; onAsk?: () => void; face?: ReactNode }) {
  return <CoachAskLine onAsk={onAsk} face={face} className="pt-2">{children}</CoachAskLine>
}
