import type { CSSProperties } from 'react'
import { tr } from '@/lib/tr'

/** The five threshold sections, in order (TR-02). Each title is its method term (CASVE). */
export type ThresholdSection = 'communication' | 'analysis' | 'synthesis' | 'valuing' | 'execution'

export const THRESHOLD_SECTIONS: ThresholdSection[] = ['communication', 'analysis', 'synthesis', 'valuing', 'execution']

/** Each section keeps one color: its unlock control, light bulb, explainer and marks use it. */
const COLORS: Record<ThresholdSection, { main: string; to: string; inkLight: string; inkDark: string }> = {
  communication: { main: '#F06252', to: '#FF8E7E', inkLight: '#C8402F', inkDark: '#FF9A8C' },
  analysis: { main: '#E89614', to: '#FFC442', inkLight: '#9A5A0C', inkDark: '#FFC56B' },
  synthesis: { main: '#14A096', to: '#42CEC4', inkLight: '#0B7D73', inkDark: '#4FD8CB' },
  valuing: { main: '#7C5CE6', to: '#AA8AFF', inkLight: '#6539D8', inkDark: '#B69CFF' },
  execution: { main: '#2B5BE0', to: '#5989FF', inkLight: '#2F5BD0', inkDark: '#8DB8FF' },
}

/** CSS variables for a section's color, set with ``data-th`` on the element that scopes it. */
export function thresholdVars(section: ThresholdSection): CSSProperties {
  const c = COLORS[section]
  return { '--th': c.main, '--th-to': c.to, '--th-ink-light': c.inkLight, '--th-ink-dark': c.inkDark } as CSSProperties
}

export function sectionTitle(section: ThresholdSection): string {
  return ({
    communication: tr('plans.threshold.communication', 'Communication'),
    analysis: tr('plans.threshold.analysis', 'Analysis'),
    synthesis: tr('plans.threshold.synthesis', 'Synthesis'),
    valuing: tr('plans.threshold.valuing', 'Valuing'),
    execution: tr('plans.threshold.execution', 'Execution'),
  })[section]
}

export type SectionExplainerCopy = { question: string; meaning: string; tips: [string, string, string] }

/** What each section is for, written for a young teen, with three tips (TR-05). */
export function sectionExplainer(section: ThresholdSection): SectionExplainerCopy {
  const all: Record<ThresholdSection, SectionExplainerCopy> = {
    communication: {
      question: tr('plans.threshold.info.communication.question', 'How am I feeling?'),
      meaning: tr('plans.threshold.info.communication.meaning', 'Communication is noticing a big change is coming, and paying attention to how it makes you feel.'),
      tips: [
        tr('plans.threshold.info.communication.tip1', 'Check in whenever it’s on your mind. Even 10 seconds counts.'),
        tr('plans.threshold.info.communication.tip2', 'Watch your trend. Feelings change, and that’s normal.'),
        tr('plans.threshold.info.communication.tip3', 'Stuck on a feeling? Talk it through with Coach.'),
      ],
    },
    analysis: {
      question: tr('plans.threshold.info.analysis.question', 'What do I need to know?'),
      meaning: tr('plans.threshold.info.analysis.meaning', 'Analysis is figuring out what you need to know before you choose: about you right now, and about what’s out there.'),
      tips: [
        tr('plans.threshold.info.analysis.tip1', 'Write any question. Big or small, it all counts.'),
        tr('plans.threshold.info.analysis.tip2', 'Some questions come from blanks in your current phase. Filling them in answers them.'),
        tr('plans.threshold.info.analysis.tip3', 'Ask people who’ve done it, or ask Coach.'),
      ],
    },
    synthesis: {
      question: tr('plans.threshold.info.synthesis.question', 'What could I do?'),
      meaning: tr('plans.threshold.info.synthesis.meaning', 'Synthesis is thinking of lots of options first, then narrowing down to the few you’d really go for.'),
      tips: [
        tr('plans.threshold.info.synthesis.tip1', 'Go wide first. Silly ideas are allowed.'),
        tr('plans.threshold.info.synthesis.tip2', 'Use your answers from Analysis to cross some off.'),
        tr('plans.threshold.info.synthesis.tip3', 'Keep two to four that feel real.'),
      ],
    },
    valuing: {
      question: tr('plans.threshold.info.valuing.question', 'Which one fits me?'),
      meaning: tr('plans.threshold.info.valuing.meaning', 'Valuing is weighing your options against what matters most to you, then choosing one, plus a backup.'),
      tips: [
        tr('plans.threshold.info.valuing.tip1', 'Rate how each option fits your values. Only you can.'),
        tr('plans.threshold.info.valuing.tip2', 'Notice which one you keep hoping for.'),
        tr('plans.threshold.info.valuing.tip3', 'Pick a backup so you’re never stuck.'),
      ],
    },
    execution: {
      question: tr('plans.threshold.info.execution.question', 'Get ready to go'),
      meaning: tr('plans.threshold.info.execution.meaning', 'Execution is doing the things that get you ready, before the change happens.'),
      tips: [
        tr('plans.threshold.info.execution.tip1', 'Make each goal something you can finish.'),
        tr('plans.threshold.info.execution.tip2', 'Tick them off in the phase you’re in now.'),
        tr('plans.threshold.info.execution.tip3', 'Finish them all for a big moment.'),
      ],
    },
  }
  return all[section]
}

/** A check-in's mood (TR-06), from low to high. */
export type Mood = 'worried' | 'unsure' | 'okay' | 'hopeful' | 'excited'

export const MOODS: Mood[] = ['worried', 'unsure', 'okay', 'hopeful', 'excited']

export function moodLabel(mood: Mood): string {
  return ({
    worried: tr('plans.threshold.mood.worried', 'Worried'),
    unsure: tr('plans.threshold.mood.unsure', 'Unsure'),
    okay: tr('plans.threshold.mood.okay', 'Okay'),
    hopeful: tr('plans.threshold.mood.hopeful', 'Hopeful'),
    excited: tr('plans.threshold.mood.excited', 'Excited'),
  })[mood]
}
