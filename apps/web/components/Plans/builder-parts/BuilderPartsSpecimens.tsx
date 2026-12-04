'use client'

import { useState, type ReactNode } from 'react'
import { ChatCircle, FileText, Path, UsersThree, Briefcase } from '@phosphor-icons/react'
import { planVars } from '@components/Goals/planColors'
import { BuilderStepRow, FIELD_BOX, LabeledField, Segmented, ToggleRow } from '.'

type SpecimenFrame = (props: { title: string; source: string; children: ReactNode }) => ReactNode // eslint-disable-line no-unused-vars

/** Live specimens of the v0.13.0 plan builder parts (D-16 to D-19) for the /design-system catalog. */
export default function BuilderPartsSpecimens({ Specimen }: { Specimen: SpecimenFrame }) {
  const [open, setOpen] = useState('resume')
  const [review, setReview] = useState(true)
  const [who, setWho] = useState<'learner' | 'staff'>('learner')
  const base = 'apps/web/components/Plans/builder-parts/'
  return <>
    <Specimen title="Plan builder step row (D-16)" source={`${base}BuilderStepRow.tsx`}>
      <div data-plan="" style={planVars('violet')} className="grid max-w-[640px] gap-2.5">
        <BuilderStepRow icon={Path} activity title="Take the career interest quiz" summary="Activity · plays in the app · scored" onOpen={() => setOpen('quiz')} selected={open === 'quiz'} />
        <BuilderStepRow icon={UsersThree} title="Meet with your counselor" summary="Nothing to hand in · due week 2" marks={['staff']} onOpen={() => setOpen('meet')} selected={open === 'meet'} />
        <BuilderStepRow icon={Briefcase} title="Shadow someone at work" summary="Photo · Written answer · due Mar 14" marks={['confirm', 'outcome']} onOpen={() => setOpen('shadow')} selected={open === 'shadow'} />
        <BuilderStepRow icon={FileText} title="Draft your resume" summary="File · Written answer · due week 2" marks={['reviewed']} onOpen={() => setOpen('resume')} selected={open === 'resume'} />
        <BuilderStepRow icon={ChatCircle} title="Ask a teacher for a recommendation" summary="Checkbox" onOpen={() => setOpen('ask')} selected={open === 'ask'} />
      </div>
    </Specimen>
    <Specimen title="Toggle row (D-17), segmented control (D-18) and labeled field (D-19)" source={`${base}BuilderControls.tsx`}>
      <div data-plan="" style={planVars('violet')} className="grid max-w-[392px] gap-5">
        <ToggleRow label="Review before it counts" detail="Staff approve it before it counts as done" checked={review} onChange={setReview} />
        <ToggleRow label="Learners can skip it" detail="It doesn’t hold up the stage" checked={false} onChange={() => {}} disabled />
        <Segmented label="Who marks it done" options={[{ value: 'learner', label: 'The learner' }, { value: 'staff', label: 'Staff' }] as const} value={who} onChange={setWho} />
        <LabeledField label="Notes for reviewers">{(id) => <input id={id} className={FIELD_BOX} placeholder="What a good one looks like" />}</LabeledField>
      </div>
    </Specimen>
  </>
}
