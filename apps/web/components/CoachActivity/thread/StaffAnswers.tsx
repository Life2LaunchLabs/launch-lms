'use client'

import { CaretLeft } from '@phosphor-icons/react'
import type { AnswerRow, StaffAnswers as Answers } from '@services/coach/activityThread'
import { tr } from '@/lib/tr'
import { WentBox } from './Made'

const tag = 'mt-1.5 inline-block rounded-md px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.06em]'

function Row({ row, name }: { row: AnswerRow; name: string }) {
  if (row.kind === 'side') {
    return <li className="grid gap-x-8 gap-y-1.5 border-t border-border px-5 py-3.5 first:border-t-0 md:grid-cols-2" data-answer-row="side">
      <div>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">{tr('coach.answers.side_question', 'Side question')}</p>
        <p className="mt-0.5 text-[15px] leading-5">{tr('coach.answers.asked_coach', 'Asked Coach: “{{text}}”', { text: row.asked })}</p>
      </div>
      <div>
        <p className="text-[15px] font-semibold leading-5">{tr('coach.answers.coach_said', 'Coach: {{text}}', { text: row.reply })}</p>
        <span className={`${tag} bg-muted text-muted-foreground`}>{name ? tr('coach.answers.asked_by', 'Asked by {{name}}', { name }) : tr('coach.answers.asked_by_learner', 'Asked by the learner')}</span>
      </div>
    </li>
  }
  const typed = row.answer_type === 'own_words' || row.answer_type === 'comment'
  const kind = row.picks ? `${row.type} · ${tr('coach.answers.up_to', 'up to {{n}}', { n: row.picks })}` : row.type
  return <li className="grid gap-x-8 gap-y-1.5 border-t border-border px-5 py-3.5 first:border-t-0 md:grid-cols-2" data-answer-row="answer">
    <div>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">{tr('coach.answers.beat_n', 'Beat {{n}}', { n: row.number })}{kind ? ` · ${kind}` : ''}</p>
      <p className="mt-0.5 text-[15px] leading-5">{row.sentence || row.question}</p>
    </div>
    <div>
      {row.items.length
        ? <p className="text-[15px] font-semibold leading-5">{typed ? `“${row.items.join(' ')}”` : row.items.join(row.answer_type === 'match' ? ' · ' : ', ')}</p>
        : <p className="text-[15px] leading-5 text-muted-foreground">{tr('coach.answers.not_answered', 'Not answered yet')}</p>}
      {row.note ? <span className={`${tag} bg-brand-soft text-brand-ink`}>{row.note}</span> : typed && row.items.length ? <span className={`${tag} bg-muted text-muted-foreground`}>{tr('coach.answers.typed', 'Typed')}</span> : null}
    </div>
  </li>
}

/**
 * A learner's coach activity as staff see it (CH-19): each beat's question and answer, what they asked Coach on the
 * side, and what the activity made. Read-only.
 */
export default function StaffAnswers({ title, goalTitle, name = '', answers, finishedOn, onBack }: { title: string; goalTitle: string; name?: string; answers: Answers; finishedOn?: string; onBack: () => void }) {
  return <div className="mx-auto min-h-[100dvh] max-w-[960px] px-5 py-6 md:px-8 md:py-8" data-staff-answers>
    <button type="button" onClick={onBack} className="flex items-center gap-1.5 rounded-md text-[14px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand">
      <CaretLeft size={16} weight="bold" aria-hidden="true" />{goalTitle}
    </button>
    <h1 className="mt-4 text-[24px] font-bold leading-8 tracking-[-0.02em]">{title}</h1>
    <p className="mt-1 text-[14px] text-muted-foreground">{finishedOn ? tr('coach.answers.finished_on', 'Coach activity · Finished {{date}}', { date: finishedOn }) : tr('coach.answers.in_progress', 'Coach activity · Not finished yet')}</p>
    <ul className="mt-6 overflow-hidden rounded-[16px] border border-border bg-card">{answers.rows.map((row, index) => <Row key={index} row={row} name={name} />)}</ul>
    {answers.went.length ? <div className="mt-5"><WentBox went={answers.went} whose={name || tr('coach.answers.the_learner', 'the learner')} compact /></div> : null}
  </div>
}
