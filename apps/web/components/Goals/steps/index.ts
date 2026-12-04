import type { StepTypeKey } from '@services/goals/types'
import type { StepDefinition } from './registry'
import { decision } from './decision'
import { event } from './event'
import { explore } from './explore'
import { activity, badge } from './linked'
import { complete } from './complete'
import { step } from './step'
import { portfolio } from './portfolio'
import { resources } from './resources'
import { routine } from './routine'
import { task } from './task'
import { upload } from './upload'
import { write } from './write'

/** The web step registry: one definition per step type, the only place a type's UI lives. */
export const STEP_TYPES: { [K in StepTypeKey]: StepDefinition<K> } = { step, complete, task, upload, write, activity, event, badge, portfolio, decision, routine, explore, resources }

/** The types a builder picks from (C-1): one step kind, activities and Complete…. The older types stay above only to show goals issued before the move. */
export const STEP_TYPE_ORDER: StepTypeKey[] = ['step', 'activity', 'complete']

export function stepDefinition<K extends StepTypeKey>(type: K): StepDefinition<K> {
  return (STEP_TYPES[type] || STEP_TYPES.step) as unknown as StepDefinition<K>
}

export type { StepActions, StepCardProps, StepDefinition, ConfigPanelProps } from './registry'
