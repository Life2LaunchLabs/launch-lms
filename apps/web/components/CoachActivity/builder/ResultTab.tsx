'use client'

import { AnswerRow } from '@components/Hub/library'
import type { ScriptAnswer } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import { cardTypeLabel } from './script'

/**
 * The answers this script asks for (CH-83): listed by their question, never named by staff. They feed only the
 * result card learners get at the end.
 */
export default function ResultAnswers({ answers }: { answers: ScriptAnswer[] }) {
  return <div className="flex flex-col gap-2">
    <h2 className="text-[18px] font-bold tracking-[-0.02em]">{tr('coach.builder.answers', 'Answers')}</h2>
    <p className="text-[13px] leading-[18px] text-muted-foreground">{tr('coach.builder.answers_hint', 'Each question’s answer, by its question. Answers are used only for the result card.')}</p>
    {answers.length ? <div className="flex flex-col gap-1.5">{answers.map((row) => <AnswerRow key={row.beat_id} question={row.question} answerType={cardTypeLabel(row.type)} />)}</div>
      : <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[13px] text-muted-foreground">{tr('coach.builder.no_answers', 'Add an Ask beat and its answer shows up here.')}</p>}
  </div>
}
