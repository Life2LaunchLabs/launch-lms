'use client'

import type { ReactNode } from 'react'
import { CalendarBlank, ChatCircleText, Check, ClipboardText, Eye, Sparkle } from '@phosphor-icons/react'
import { planVars } from '@components/Goals/planColors'
import { PhaseGoalHeader, PhaseHeader, PhaseStepCard, PlanningCard } from '.'

type SpecimenFrame = (props: { title: string; source: string; children: ReactNode }) => ReactNode // eslint-disable-line no-unused-vars

/** Live specimens of the v0.13.0 phase page parts (D-27 to D-30) for the /design-system catalog. */
export default function PhasePartsSpecimens({ Specimen }: { Specimen: SpecimenFrame }) {
  const base = 'apps/web/components/Plans/phase-parts/'
  return <>
    <Specimen title="Phase header (D-30)" source={`${base}PhaseHeader.tsx`}>
      <div className="grid items-start gap-8 lg:grid-cols-[390px_1fr]">
        <div className="overflow-hidden rounded-2xl border border-border bg-background"><PhaseHeader layout="phone" title="Junior year" when="Now · 7 months left" detail="Sep 2026 – Jun 2027 · Portland, OR · Living at home" onBack={() => {}} onMore={() => {}} /></div>
        <PhaseHeader layout="desktop" title="Junior year" when="Now · 7 months left" detail="Sep 2026 – Jun 2027 · Portland, OR · Living at home" onBack={() => {}} onMore={() => {}} />
      </div>
    </Specimen>
    <Specimen title="Phase planning card (D-29)" source={`${base}PlanningCard.tsx`}>
      <div className="grid gap-4">
        <div className="flex gap-3 overflow-x-auto pb-2"><PlanningCard area="details" progress={{ done: 3, total: 5 }} /><PlanningCard area="budget" line="+$310/mo" /><PlanningCard area="next" progress={{ done: 1, total: 3 }} /><PlanningCard area="resources" line="3 new" /><PlanningCard area="notes" line="2 notes" note="Ask about the pool job before May. Mom says" /></div>
        <div className="flex gap-3 overflow-x-auto pb-2"><PlanningCard area="budget" progress={{ done: 1, total: 4 }} /><PlanningCard area="next" line="College" /><PlanningCard area="resources" line="6 saved" /><PlanningCard area="notes" line="Add a note" /></div>
      </div>
    </Specimen>
    <Specimen title="Phase goal header (D-28) and step card (D-27)" source={`${base}PhaseGoal.tsx`}>
      <div className="grid max-w-[358px] gap-8">
        <div data-plan="" style={planVars('blue')} className="grid gap-2"><PhaseGoalHeader name="Get my driver’s license" done={3} total={7} onOpen={() => {}} /><PhaseStepCard icon={ClipboardText} title="Upload your permit photo" meta="Sent back · the photo was blurry" attention onOpen={() => {}} /><PhaseStepCard icon={CalendarBlank} title="Log 10 practice hours" meta="Due Fri · 6 of 10 hours" onOpen={() => {}} /></div>
        <div data-plan="" style={planVars('orange')} className="grid gap-2"><PhaseGoalHeader name="Land a summer job" done={2} total={6} onOpen={() => {}} /><PhaseStepCard icon={Check} title="Finish your resume" meta="Due Mon" onOpen={() => {}} /><PhaseStepCard icon={Sparkle} title="Practice an interview" meta="Up next · 10 min" onOpen={() => {}} /></div>
        <div data-plan="" style={planVars('violet')} className="grid gap-2"><PhaseGoalHeader name="Junior seminar" done={5} total={9} onOpen={() => {}} /><PhaseStepCard icon={ChatCircleText} title="Reflection: what I learned this term" meta="Overdue · was due Tue" attention onOpen={() => {}} /><PhaseStepCard icon={Eye} title="Watch: picking a career path" meta="Due Fri" onOpen={() => {}} /></div>
      </div>
    </Specimen>
  </>
}
