import type { LucideIcon } from 'lucide-react'
import { Briefcase, CalendarDays, Camera, FileText, MessagesSquare, PenLine, Play } from 'lucide-react'
import type { Step, StepKindConfig } from '@services/goals/types'
import { shortDate } from './stepText'

import { tr } from '@/lib/tr'

/** One thing a closed step on the path says it takes: a file, a note, an activity, where it goes, when it's due. */
export interface Take { key: string; icon: LucideIcon; label: string; tone?: 'plan' }

// What finishing a step of an older type takes, as a part of the one step kind would say it (as the shared preview does).
const OLD_TYPES: Record<string, 'file' | 'text'> = { upload: 'file', write: 'text' }

function partWord(kind: string, min = 1): string {
  if (kind === 'photo') return min > 1 ? tr('goals.step_takes.photos', '{{count}} photos', { count: min }) : tr('goals.step_takes.photo', 'Photo')
  if (kind === 'file') return min > 1 ? tr('goals.step_takes.files', '{{count}} files', { count: min }) : tr('goals.step_takes.file', 'File')
  return tr('goals.step_takes.note', 'Note')
}

const ICONS: Record<string, LucideIcon> = { file: FileText, photo: Camera, text: PenLine }

/**
 * What a step takes, shown under its title while the row is closed (PN-03): every required file, photo or
 * written part by its name, an activity as an activity, where it goes when it's done, and its due date.
 * A step you just do (a checkbox, or nothing at all) takes nothing, so it shows none.
 */
export function stepTakes(step: Step): Take[] {
  const takes: Take[] = []
  if (step.type === 'step') {
    const config = step.config as StepKindConfig
    for (const part of config.parts || []) {
      if (!part?.key || part.required === false || !ICONS[part.kind]) continue
      const label = part.label?.trim() || partWord(part.kind, part.min)
      takes.push({ key: part.key, icon: ICONS[part.kind], label })
    }
    if (config.outcome?.kind) takes.push({ key: 'outcome', icon: Briefcase, label: tr('goals.step_takes.portfolio', 'Portfolio') })
  } else if (OLD_TYPES[step.type]) {
    const kind = OLD_TYPES[step.type]
    takes.push({ key: kind, icon: ICONS[kind], label: partWord(kind) })
  } else if (step.type === 'activity') {
    const coach = Boolean((step.config as { coach?: boolean | null }).coach)
    takes.push({ key: 'activity', icon: coach ? MessagesSquare : Play, label: coach ? tr('goals.step_takes.coach_activity', 'Coach activity') : tr('goals.step_takes.activity', 'Activity'), tone: 'plan' })
  }
  const due = shortDate(step.due_date)
  if (due) takes.push({ key: 'due', icon: CalendarDays, label: tr('goals.step_takes.closes', 'Closes {{date}}', { date: due }) })
  return takes
}

/** Whether a row shows what its step takes: while there's still something to do, not once it's done or handed in. */
export const showsTakes = (step: Step) => step.state === 'open' || step.state === 'started' || step.state === 'locked'
