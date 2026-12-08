'use client'

import type { ReactNode } from 'react'
import { Bus, CookingPot, Exam, PiggyBank } from '@phosphor-icons/react'
import {
  BranchMarker, CheckInTracker, DetailRow, CompareTable, FitLine, GoalEntryRow, LockedSections, OptionRow, QuestionRow, SectionExplainerBody, SectionHeader,
  SuggestedQuestionRow, ThresholdExplainerBody, THRESHOLD_SECTIONS, UnlockControl, thresholdVars,
} from '.'

type SpecimenFrame = (props: { title: string; source: string; children: ReactNode }) => ReactNode // eslint-disable-line no-unused-vars

const noop = () => {}
const options = [
  { key: 'a', title: 'Electrician apprentice', color: 'orange', rank: '1st' },
  { key: 'b', title: 'Community college', color: 'violet', rank: '2nd' },
  { key: 'c', title: 'Work + gap year', color: 'teal', rank: '3rd' },
]

/** Live specimens of the v0.13.0 threshold parts (D-34 to D-42) for the /design-system catalog. */
export default function ThresholdPartsSpecimens({ Specimen }: { Specimen: SpecimenFrame }) {
  const base = 'apps/web/components/Plans/threshold-parts/'
  return <>
    <Specimen title="Unlock control (D-34)" source={`${base}SectionParts.tsx`}>
      <div className="grid max-w-[358px] gap-4">
        <UnlockControl section="analysis" line="You’ve checked in 6 times. Ready to dig in?" onUnlock={noop} />
        <UnlockControl section="synthesis" line="3 questions answered. They’ll help sort your options." onUnlock={noop} />
        <UnlockControl section="valuing" line="3 options ready. Time to weigh them up." onUnlock={noop} />
        <UnlockControl section="execution" line="You chose Electrician apprentice. Let’s get you ready." onUnlock={noop} />
      </div>
    </Specimen>
    <Specimen title="Threshold section header (D-35)" source={`${base}SectionParts.tsx`}>
      <div className="grid max-w-[358px] gap-4">
        {THRESHOLD_SECTIONS.map((section) => <SectionHeader key={section} section={section} onExplain={noop} onAdd={section === 'communication' || section === 'valuing' ? undefined : noop} onMore={noop} />)}
      </div>
    </Specimen>
    <Specimen title="Check-in tracker (D-36)" source={`${base}ThresholdRows.tsx`}>
      <div className="grid max-w-[358px] gap-4">
        <div data-th="" style={thresholdVars('communication')} className="grid gap-3 rounded-[20px] bg-[var(--th-tint)] px-4 py-3.5">
          <SectionHeader section="communication" onExplain={noop} onMore={noop} />
          <CheckInTracker onCheckIn={noop} onOpen={noop} checkIns={[{ key: '1', mood: 'worried', date: 'Nov 18' }, { key: '2', mood: 'unsure', date: 'Nov 22' }, { key: '3', mood: 'unsure', date: 'Nov 27' }, { key: '4', mood: 'okay', date: 'Dec 1' }, { key: '5', mood: 'hopeful', date: 'Dec 4' }, { key: '6', mood: 'excited', date: 'Dec 6' }]} />
        </div>
        <div data-th="" style={thresholdVars('communication')} className="grid gap-3 rounded-[20px] bg-[var(--th-tint)] px-4 py-3.5"><CheckInTracker onCheckIn={noop} checkIns={[]} /></div>
      </div>
    </Specimen>
    <Specimen title="Question rows (D-37)" source={`${base}ThresholdRows.tsx`}>
      <div className="grid max-w-[358px] gap-1.5">
        <QuestionRow question="Do apprentices get paid while they train?" answer="About $19/hr to start" onOpen={noop} />
        <QuestionRow question="What do I spend each month now?" fromPhase="From senior year · Fill in my budget" onOpen={noop} />
        <QuestionRow question="Who could I ask about a trade?" onOpen={noop} />
        <SuggestedQuestionRow question="How long is an electrician apprenticeship?" onAdd={noop} />
        <SuggestedQuestionRow question="What does a first apartment cost near Portland?" onAdd={noop} />
      </div>
    </Specimen>
    <Specimen title="Option row (D-38)" source={`${base}ThresholdRows.tsx`}>
      <div className="grid max-w-[358px]">
        <OptionRow title="Electrician apprentice" changes="Move out, start earning, train on the job" insight="Paid while training" rank="1st" color="orange" onOpen={noop} />
        <OptionRow title="Community college" changes="New school, still living at home" insight="Fits my budget" rank="2nd" color="violet" onOpen={noop} />
        <OptionRow title="Four-year university" setAside="Costs more than my budget" onOpen={noop} />
      </div>
    </Specimen>
    <Specimen title="Goal entry row (D-39)" source={`${base}ThresholdRows.tsx`}>
      <div className="grid max-w-[358px]">
        <GoalEntryRow title="Pass the apprenticeship math test" icon={Exam} done={3} total={3} onOpen={noop} />
        <GoalEntryRow title="Save $2,700 for deposit and first month" icon={PiggyBank} done={4} total={5} onOpen={noop} />
        <GoalEntryRow title="Cook 5 cheap meals on my own" icon={CookingPot} done={2} total={5} onOpen={noop} />
        <GoalEntryRow title="Get to the job site without a ride" icon={Bus} done={1} total={4} flag="May not fit Community college" onOpen={noop} />
      </div>
    </Specimen>
    <Specimen title="Section explainer sheet (D-40)" source={`${base}SectionExplainer.tsx`}>
      <div className="flex gap-6 overflow-x-auto pb-2">
        {THRESHOLD_SECTIONS.map((section) => <div key={section} className="w-[390px] shrink-0 rounded-[28px] border border-border bg-popover px-6 py-7"><SectionExplainerBody section={section} onDone={noop} /></div>)}
        <div className="w-[390px] shrink-0 rounded-[28px] border border-border bg-[color-mix(in_srgb,#7c5ce6_8%,hsl(var(--popover)))] px-6 py-7"><ThresholdExplainerBody onDone={noop} /></div>
      </div>
    </Specimen>
    <Specimen title="Locked sections list (D-41)" source={`${base}SectionParts.tsx`}>
      <div className="max-w-[358px]"><LockedSections sections={['analysis', 'synthesis', 'valuing', 'execution']} /></div>
    </Specimen>
    <Specimen title="Comparison table (D-42)" source={`${base}CompareTable.tsx`}>
      <div className="grid gap-8 lg:grid-cols-[358px_1fr]">
        {[0, 1].map((wide) => <div key={wide} className="min-w-0 overflow-hidden px-4"><CompareTable options={options} rows={[
          { key: 'changes', label: 'What changes', cells: [<ul key="a"><li>• Move out to my own place</li><li>• Start earning</li></ul>, <ul key="b"><li>• New school</li><li>• Still living at home</li></ul>, <ul key="c"><li>• Start working full time</li></ul>] },
          { key: 'money', label: 'Money a month', cells: ['+$1,950 pay, about $1,350 to live', '$140 for classes', '+$1,600 pay'] },
          { key: 'values', label: 'Fits my values (you rate)', cells: [<span key="a" className="grid gap-1.5"><FitLine value="Family" fit="partly" /><FitLine value="Freedom" fit="fits" /></span>, <span key="b" className="grid gap-1.5"><FitLine value="Family" fit="fits" /><FitLine value="Freedom" fit="partly" /></span>, null] },
          { key: 'gaps', label: 'Still to fill in', cells: ['All filled in', 'All filled in', { gap: 'Where you’d live', onFill: noop }] },
        ]} /></div>)}
      </div>
    </Specimen>
    <Specimen title="Branch marker (D-43)" source={`${base}MapParts.tsx`}>
      <div className="flex flex-wrap gap-3"><BranchMarker section="communication" onOpen={noop} /><BranchMarker section="valuing" onOpen={noop} /><BranchMarker section="execution" onOpen={noop} /></div>
    </Specimen>
    <Specimen title="Detail row for a new next phase (D-44)" source={`${base}MapParts.tsx`}>
      <div className="grid max-w-[358px] gap-3">
        <p className="text-sm font-bold">What’s changing</p>
        <div className="rounded-[18px] bg-muted px-3.5 py-0.5"><DetailRow label="School or work" current="Lincoln High, 12th grade" next="Trades program, Portland CC" onOpen={noop} /><DetailRow label="Dates" current="Sep 2026 – Jun 2027" next="Sep 2027 – Jun 2028" onOpen={noop} /></div>
        <p className="text-sm font-bold">Same as Senior year</p>
        <div className="rounded-[18px] bg-muted px-3.5 py-0.5"><DetailRow label="Where I live" current="At home, Portland" onOpen={noop} /><DetailRow label="Money" current="$600 a month from my job" onOpen={noop} /></div>
      </div>
    </Specimen>
  </>
}
