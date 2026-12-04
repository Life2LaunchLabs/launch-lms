'use client'

import React from 'react'
import { Check, RotateCcw } from 'lucide-react'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { Question } from '@components/Pages/Portfolio/v2/InterestQuizPage'
import { Sorting } from '@components/Pages/Portfolio/v2/PictureSortPage'
import { getInterestQuiz, getPictureSort, type InterestQuiz, type PictureSort } from '@services/portfolio/records'
import { PathwayAssessment } from './PathwayAssessment'

import { tr } from '@/lib/tr'

// A built-in assessment in an activity (C-7): the interest quiz, the picture sort or the pathway profiler (C-8), asked the same way as on
// the portfolio. Answering the last one hands the answers to the page; finishing the activity saves the result
// to the portfolio, exactly as taking it there does.

type Answers = number[] | Record<string, number>

function useMaterial(kind: string) {
  const session = useLHSession() as any
  const token = session?.data?.tokens?.access_token
  const [quiz, setQuiz] = React.useState<InterestQuiz | null>(null)
  const [sort, setSort] = React.useState<PictureSort | null>(null)
  const [failed, setFailed] = React.useState(false)
  React.useEffect(() => {
    if (!token) return
    const load = kind === 'picture_sort' ? getPictureSort(token).then((found) => setSort(found.sort)) : getInterestQuiz(token).then((found) => setQuiz(found.quiz))
    load.catch(() => setFailed(true))
  }, [kind, token])
  return { quiz, sort, failed }
}

type BlockProps = { kind: string; answer: any; setAnswer: (value: any) => void; setUnlocked: (value: boolean) => void } // eslint-disable-line no-unused-vars

export function AssessmentBlock(props: BlockProps) {
  return props.kind === 'pathway_profiler' ? <PathwayAssessment {...props} /> : <QuizOrSort {...props} />
}

function QuizOrSort({ kind, answer, setAnswer, setUnlocked }: BlockProps) {
  const { quiz, sort, failed } = useMaterial(kind)
  const saved = answer?.answers as Answers | undefined
  const [answers, setAnswers] = React.useState<Answers>(saved || (kind === 'picture_sort' ? {} : []))
  const total = kind === 'picture_sort' ? sort?.cards.length || 0 : quiz?.items.length || 0
  const count = Array.isArray(answers) ? answers.length : Object.keys(answers).length
  const complete = total > 0 && count >= total

  const cards = sort?.cards || []
  const current = cards.find((item) => !(item.key in (answers as Record<string, number>))) || cards[0]
  const answerWith = (value: number) => setAnswers(kind === 'picture_sort' ? { ...(answers as Record<string, number>), [current.key]: value } : [...(answers as number[]), value])
  const back = () => {
    if (Array.isArray(answers)) return setAnswers(answers.slice(0, -1))
    const last = cards.map((item) => item.key).filter((key) => key in answers).pop()
    if (!last) return
    const next = { ...answers }
    delete next[last]
    setAnswers(next)
  }

  React.useEffect(() => {
    setUnlocked(complete)
    if (complete) setAnswer({ answers })
  }, [complete]) // eslint-disable-line react-hooks/exhaustive-deps

  // The same keys as on the portfolio: 1 to 5 for the quiz, ← ↓ → for the pictures, Backspace goes back.
  const keys = React.useRef<(event: KeyboardEvent) => void>(() => {}) // eslint-disable-line no-unused-vars
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  React.useEffect(() => {
    keys.current = (event) => {
      if (complete || !total || (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(event.target.tagName))) return
      const value = kind === 'picture_sort' ? ({ ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2 } as Record<string, number>)[event.key] : /^[1-5]$/.test(event.key) ? Number(event.key) - 1 : undefined
      if (value !== undefined) { event.preventDefault(); answerWith(value) } else if (event.key === 'Backspace' && count) { event.preventDefault(); back() }
    }
  })

  if (failed) return <p className="text-sm font-semibold text-destructive">{tr('learning.assessment.could_not_load', 'This couldn’t load. Try again in a moment.')}</p>
  if (!total) return <div className="h-64 animate-pulse rounded-3xl bg-muted" />
  if (complete) return <div className="grid justify-items-center gap-3 rounded-3xl border-2 border-border bg-card px-6 py-8 text-center">
    <span className="grid h-12 w-12 place-items-center rounded-full bg-[#8B5CF6] text-white"><Check className="h-6 w-6" aria-hidden="true" /></span>
    <p className="text-lg font-extrabold">{tr('learning.assessment.all_answered', 'All answered')}</p>
    <p className="max-w-sm text-sm font-semibold text-muted-foreground">{tr('learning.assessment.finish_to_save', 'Finish to see your result. It goes in your portfolio under What I’m like.')}</p>
    <button type="button" onClick={() => { setAnswers(kind === 'picture_sort' ? {} : []); setAnswer(null) }} className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{tr('learning.assessment.start_over', 'Start over')}
    </button>
  </div>

  if (kind === 'picture_sort' && sort) return <Sorting sort={sort} card={current} done={count} saving={false} onAnswer={answerWith} onBack={back} />
  return <Question quiz={quiz!} answers={answers as number[]} saving={false} onAnswer={answerWith} onBack={back} />
}
