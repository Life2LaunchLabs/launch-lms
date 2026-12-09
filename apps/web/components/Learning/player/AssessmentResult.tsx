'use client'

import React from 'react'

import { ResultCard } from '@components/Pages/Portfolio/v2/ResultCard'
import { tr } from '@/lib/tr'

// The last page of a built-in activity (C-7, C-8): the card its answers make, built by the API with the same code
// that saves it (`assessment.preview` in the run's render variables), so it looks just as it will on What I'm like.
// Finishing the activity saves it to the portfolio.

export function AssessmentResult({ preview }: { preview: any }) {
  if (!preview?.result) return <p className="text-sm font-semibold text-muted-foreground">{tr('learning.assessment.answer_all', 'Answer every page to see your result.')}</p>
  return <section className="mx-auto grid w-full max-w-md gap-3" data-assessment-result={preview.kind}>
    <ResultCard as="div" result={preview.result} />
    <p className="text-center text-sm font-semibold text-muted-foreground">{tr('learning.assessment.save_puts', 'Saving puts it on your portfolio under What I’m like.')}</p>
  </section>
}
