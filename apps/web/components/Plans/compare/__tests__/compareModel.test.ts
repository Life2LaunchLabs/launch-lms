import { describe, expect, test } from 'bun:test'
import type { Phase } from '@services/life/life'
import { careerPathway, changesByOption, gapsOf, nextFit, ranked, skillsLine } from '../compareModel'

const ph = (id: string, extra: Partial<Phase> = {}): Phase => ({ id, title: id, kind: 'other', months: 12, lines: [], ...extra })
const senior = ph('senior', { living: 'family', activities: [{ kind: 'learning', level: 'hs' }] })
const job = ph('job', { living: 'own', activities: [{ kind: 'working', career: '47-2111.00', career_title: 'Electricians', apprentice: true }], lines: [{ id: 'l', cat: 'rent', side: 'out' } as never], rank: 0 })
const college = ph('college', { living: 'own', activities: [{ kind: 'learning', level: 'cc', school: 'Portland CC' }], rank: 1 })
const gap = ph('gap', { undated: true, rank: 2 })

describe('PL-14 comparison', () => {
  test('TR-21 changes every option shares show once, and each option keeps its own, in words', () => {
    const { shared, each } = changesByOption(senior, [job, college])
    expect(shared).toEqual(['Move out'])
    expect(each[0]).toEqual(['Start earning', 'No school'])
    expect(each[1].some((c) => /portland cc/i.test(c))).toBe(true)
    expect(each.flat().some((c) => /\d/.test(c) && /change/i.test(c))).toBe(false)
  })

  test('TR-22 an option missing something another option has shows the gap', () => {
    const gaps = gapsOf([job, college, gap], { job: 'Math test in Feb' })
    expect(gaps[0]).toEqual([])
    expect(gaps[1]).toEqual(['budget', 'getting_in'])
    expect(gaps[2]).toEqual(['activities', 'living', 'dates', 'budget', 'getting_in'])
    // Nothing is a gap when no option has it.
    expect(gapsOf([college, ph('x', { living: 'own', activities: [{ kind: 'gap' }] })], {})).toEqual([[], []])
  })

  test('TR-21 skills are suggested only from the learner pathway and the work the option leads to', () => {
    expect(careerPathway('47-2111.00')).toBe('build')
    expect(careerPathway('29-1141.00')).toBe('care')
    expect(careerPathway(null)).toBe(null)
    expect(skillsLine('build', job)).toEqual({ text: 'Fits your Build pathway', tone: 'good' })
    expect(skillsLine('care', job).tone).toBe('warn')
    expect(skillsLine(null, job)).toEqual({ text: 'Nothing to go on yet', tone: 'muted' })
    expect(skillsLine('build', college).tone).toBe('muted')
  })

  test('TR-21 a value rating moves on with each tap and clears after doesn’t fit', () => {
    expect([nextFit(null), nextFit('fits'), nextFit('partly'), nextFit('not')]).toEqual(['fits', 'partly', 'not', null])
  })

  test('TR-23 options come in the learner’s ranking', () => {
    expect(ranked([gap, college, job]).map((p) => p.id)).toEqual(['job', 'college', 'gap'])
  })
})
