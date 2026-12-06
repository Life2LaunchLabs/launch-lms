'use client'

import { useState, type ReactNode } from 'react'
import { ListChecks } from '@phosphor-icons/react'
import { planVars } from '@components/Goals/planColors'
import { ActionToast, AddPartChip, FinishStageBar, OutcomeRow, PLAN_HEADER_BUTTON, PlanHeader, PlanStageDivider, PlanStageHeader, PlanStepCard, StepPartRow, UpChip, type PlanStepState, type StepPartKind } from '.'

type SpecimenFrame = (props: { title: string; source: string; children: ReactNode }) => ReactNode // eslint-disable-line no-unused-vars

const STATES: [PlanStepState, string?][] = [['up-next', 'Photos · Story'], ['check-only'], ['has-parts', 'Resume · Note'], ['done', 'Nice, that was quick'], ['sent-back', 'Ms. Rivera: add what surprised you'], ['waiting', 'Ms. Rivera is reviewing'], ['activity', 'Activity · 15 min'], ['locked', 'Later stage']]
const KINDS: StepPartKind[] = ['file', 'photo', 'text', 'check', 'tracker', 'date']

/** Live specimens of the v0.13.0 plan parts (D-1 to D-8) for the /design-system catalog. */
export default function PlanPartsSpecimens({ Specimen }: { Specimen: SpecimenFrame }) {
  const [checked, setChecked] = useState(false)
  const [saved, setSaved] = useState(false)
  const base = 'apps/web/components/Plans/parts/'
  return <>
    <Specimen title="Plan step card (D-1)" source={`${base}PlanStepCard.tsx`}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid max-w-[358px] gap-4">{STATES.map(([state, meta]) => <PlanStepCard key={state} state={state === 'check-only' && checked ? 'done' : state} title="Find my senior capstone painting" meta={state === 'check-only' && checked ? 'Nice, that was quick' : meta} onOpen={() => {}} onCheck={() => setChecked(true)} />)}</div>
        <div data-plan="" style={planVars('teal')} className="grid max-w-[358px] content-start gap-4"><p className="text-xs font-semibold text-muted-foreground">In a teal plan</p><PlanStepCard state="up-next" title="Visit a college fair" meta="Photo · Note" onOpen={() => {}} /><PlanStepCard state="has-parts" title="Draft your resume" meta="Resume" onOpen={() => {}} /></div>
      </div>
    </Specimen>
    <Specimen title="Stage divider (D-2), finish stage bar (D-3) and up chip (D-4)" source={`${base}PlanPathBars.tsx`}>
      <div className="grid max-w-[358px] gap-5">
        <PlanStageDivider label="Stage 1" name="Get ready" />
        <PlanStageDivider label="Semester 2" name="Get some experience" quiet />
        <p className="text-xs font-semibold text-muted-foreground">The staff path's stage header</p>
        <div data-plan="" style={planVars('pink')}><PlanStageHeader number={2} name="Make it real" done={0} total={3} onDetails={() => {}} /></div>
        <FinishStageBar number={1} ready={false} />
        <FinishStageBar number={1} ready onFinish={() => {}} />
        <div className="flex gap-3"><UpChip count={2} onClick={() => {}} /><UpChip count={1} onClick={() => {}} /></div>
      </div>
    </Specimen>
    <Specimen title="Plan header (D-33)" source={`${base}PlanHeader.tsx`}>
      <div className="grid max-w-[560px] gap-4">
        <div data-plan="" style={planVars('purple')} className="overflow-hidden rounded-2xl"><PlanHeader eyebrow="Senior year" title="Get ready for the senior art show" onBack={() => {}} backLabel="Back to Senior year" progress={{ done: 5, total: 11 }}
          end={<button type="button" className={PLAN_HEADER_BUTTON} aria-label="Your goals"><ListChecks size={24} weight="bold" aria-hidden="true" /></button>} /></div>
        <div data-plan="" style={planVars('teal')} className="overflow-hidden rounded-2xl"><PlanHeader title="Career Pathways · 10th grade" onBack={() => {}} progress={{ done: 0, total: 9 }} /></div>
      </div>
    </Specimen>
    <Specimen title="Step part row (D-5), add a part chip (D-6) and outcome row (D-7)" source={`${base}StepTrayParts.tsx`}>
      <div className="grid max-w-[350px] gap-3">
        <StepPartRow kind="file" label="Resume" required saved={saved ? 'resume-v2.pdf' : undefined} onAction={() => setSaved(!saved)} />
        <StepPartRow kind="file" label="Resume" required={false} onAction={() => {}} />
        <StepPartRow kind="text" label="What surprised you" required saved="The studio was quieter than I…" onAction={() => {}} />
        <div className="flex flex-wrap gap-2">{KINDS.map((kind) => <AddPartChip key={kind} kind={kind} onAdd={() => {}} />)}</div>
        <OutcomeRow kind="project" onRemove={() => {}} />
        <OutcomeRow kind="experience" onRemove={() => {}} />
      </div>
    </Specimen>
    <Specimen title="Toast with one action (D-8)" source={`${base}ActionToast.tsx`}>
      <ActionToast message="Added to your portfolio" actionLabel="View" onAction={() => {}} />
    </Specimen>
  </>
}
