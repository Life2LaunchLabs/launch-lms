import { describe, expect, test } from 'bun:test'
import type { Activity, Phase } from '@services/life/life'
import { suggestLines } from '@components/LifePlan/prefill'
import { activityText } from '../setup'

// PL-15 (DEV-350): a phase's activities are the learner's experiences, the same records the portfolio shows.
const job: Activity = { kind: 'working', career: '29-2056.00', career_title: 'Vet tech', employer: 'Lane Vet', experience_uuid: 'tml_1' }
const phase = (id: string, activities: Activity[]): Phase => ({ id, title: id, kind: 'other', months: 12, lines: [], activities }) as Phase

describe('PL-15 experiences in phases', () => {
  test('R1 an experience that is neither school nor work reads as what it is', () => {
    expect(activityText({ kind: 'other', title: 'Volunteering at the shelter', experience_uuid: 'tml_2' })).toBe('Volunteering at the shelter')
    expect(activityText({ kind: 'other' })).not.toBe('')
  })

  test('R5 a job that spans two phases suggests its pay in each of them', () => {
    const pay = (p: Phase) => suggestLines(p).filter((s) => s.item === 'job').map((s) => s.settings.soc)
    expect(pay(phase('college', [job, { kind: 'learning', level: 'uni' }]))).toEqual(['29-2056'])
    expect(pay(phase('work', [job]))).toEqual(['29-2056'])
  })
})
