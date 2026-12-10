'use client'

import type { ReactNode } from 'react'
import { CalendarBlank, ChatCircleText, Check, ClipboardText, Eye, Sparkle } from '@phosphor-icons/react'
import { planVars } from '@components/Goals/planColors'
import { Briefcase, Car } from 'lucide-react'
import { BudgetTile, DetailsTile, DoneTodayRow, GoalChip, GoalsHeading, NotesTile, PhaseGoalCard, PhaseGoalHeader, PhaseHeader, PhaseStepCard, PhaseTabs, PlanningCard, StartHereCard, ThresholdTile, TodayCount, ToolTiles } from '.'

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
    <Specimen title="Phase tabs and Today list (DEV-353)" source={`${base}TodayParts.tsx`}>
      <div className="grid max-w-[390px] gap-4 rounded-3xl bg-shell p-4">
        <PhaseTabs value="goals" onChange={() => {}} idBase="specimen-tab" tabs={[{ key: 'goals', label: 'Goals', progress: { done: 3, total: 8 } }, { key: 'resources', label: 'Resources', line: '3 new' }, { key: 'tools', label: 'Tools', progress: { done: 1, total: 4 } }]} />
        <div className="grid gap-2.5 rounded-[28px] bg-popover p-5">
          <TodayCount done={3} total={8} />
          <div style={planVars('blue')} data-plan=""><StartHereCard title="Upload your permit photo" note="Sent back: the photo was blurry." chip={<GoalChip name="Driver’s license" icon={<Car />} />} onStart={() => {}} /></div>
          <div style={planVars('lime')} data-plan=""><PhaseStepCard icon={Check} title="Finish your resume" chip={<GoalChip name="Summer job" icon={<Briefcase />} />} meta="Due Mon" onOpen={() => {}} /></div>
          <DoneTodayRow count={3} open={false} onToggle={() => {}} />
          <GoalsHeading onAdd={() => {}} />
          <div style={planVars('blue')} data-plan=""><PhaseGoalCard name="Get my driver’s license" icon={<Car />} done={3} total={7} onOpen={() => {}} /></div>
          <div style={planVars('lime')} data-plan=""><PhaseGoalCard name="Land a summer job" icon={<Briefcase />} done={2} total={6} onOpen={() => {}} /></div>
        </div>
      </div>
    </Specimen>
    <Specimen title="Phase tool tiles (DEV-353)" source={`${base}ToolTiles.tsx`}>
      <div className="max-w-[390px] rounded-[28px] bg-popover p-5">
        <ToolTiles>
          <DetailsTile month="Jun" year="2027" place="Portland, OR" progress={{ done: 2, total: 4 }} line="2 to add" />
          <BudgetTile net="+$310" series={[120, 180, 150, 240, 220, 300, 310]} progress={{ done: 3, total: 3 }} line="Set" />
          <ThresholdTile caption="Leaving senior year" progress={{ done: 1, total: 5 }} line="Start when ready" />
          <NotesTile note="Ask about the pool job before May. Mom says the rec center hires in March!" line="2 notes" />
        </ToolTiles>
      </div>
    </Specimen>
    <Specimen title="Phase planning card (D-29)" source={`${base}PlanningCard.tsx`}>
      <div className="grid gap-4">
        <div className="flex gap-3 overflow-x-auto pb-2"><PlanningCard area="details" progress={{ done: 3, total: 5 }} /><PlanningCard area="budget" line="+$310/mo" /><PlanningCard area="next" progress={{ done: 2, total: 5 }} /><PlanningCard area="resources" line="3 new" /><PlanningCard area="notes" line="2 notes" note="Ask about the pool job before May. Mom says" /></div>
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
