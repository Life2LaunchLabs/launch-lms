import { BookOpen, Briefcase, CalendarDays, Camera, ClipboardList, DollarSign, FileText, GraduationCap, Heart, Lightbulb, ListChecks, Mail, MapPin, MessageCircle, Mic, Palette, PenLine, Phone, Search, Sparkles, Star, Users } from 'lucide-react'
import React from 'react'
import type { Step } from '@services/goals/types'

import { tr } from '@/lib/tr'

export type StepIconKey = 'sparkles' | 'search' | 'people' | 'chat' | 'phone' | 'mail' | 'pen' | 'file' | 'camera' | 'palette' | 'book' | 'school' | 'briefcase'
  | 'calendar' | 'place' | 'money' | 'heart' | 'idea' | 'mic' | 'star' | 'list' | 'checks'

/** The marks a step can carry on the path (PN-21), in the order the picker shows them. */
export const STEP_ICONS: Array<{ key: StepIconKey; label: string; icon: React.ElementType }> = [
  { key: 'sparkles', get label() { return tr('goals.step_icons.sparkles', 'Sparkles') }, icon: Sparkles },
  { key: 'search', get label() { return tr('goals.step_icons.search', 'Look into it') }, icon: Search },
  { key: 'people', get label() { return tr('goals.step_icons.people', 'People') }, icon: Users },
  { key: 'chat', get label() { return tr('goals.step_icons.chat', 'Talk') }, icon: MessageCircle },
  { key: 'phone', get label() { return tr('goals.step_icons.phone', 'Call') }, icon: Phone },
  { key: 'mail', get label() { return tr('goals.step_icons.mail', 'Email') }, icon: Mail },
  { key: 'pen', get label() { return tr('goals.step_icons.pen', 'Write') }, icon: PenLine },
  { key: 'file', get label() { return tr('goals.step_icons.file', 'Document') }, icon: FileText },
  { key: 'camera', get label() { return tr('goals.step_icons.camera', 'Photo') }, icon: Camera },
  { key: 'palette', get label() { return tr('goals.step_icons.palette', 'Make something') }, icon: Palette },
  { key: 'book', get label() { return tr('goals.step_icons.book', 'Read or study') }, icon: BookOpen },
  { key: 'school', get label() { return tr('goals.step_icons.school', 'School') }, icon: GraduationCap },
  { key: 'briefcase', get label() { return tr('goals.step_icons.briefcase', 'Work') }, icon: Briefcase },
  { key: 'calendar', get label() { return tr('goals.step_icons.calendar', 'Date') }, icon: CalendarDays },
  { key: 'place', get label() { return tr('goals.step_icons.place', 'Go somewhere') }, icon: MapPin },
  { key: 'money', get label() { return tr('goals.step_icons.money', 'Money') }, icon: DollarSign },
  { key: 'heart', get label() { return tr('goals.step_icons.heart', 'Heart') }, icon: Heart },
  { key: 'idea', get label() { return tr('goals.step_icons.idea', 'Idea') }, icon: Lightbulb },
  { key: 'mic', get label() { return tr('goals.step_icons.mic', 'Speak') }, icon: Mic },
  { key: 'star', get label() { return tr('goals.step_icons.star', 'Star') }, icon: Star },
  { key: 'list', get label() { return tr('goals.step_icons.list', 'List') }, icon: ClipboardList },
  { key: 'checks', get label() { return tr('goals.step_icons.checks', 'Checklist') }, icon: ListChecks },
]

/** Words in a step's title and the mark they suggest, first match wins. */
const RULES: Array<[RegExp, StepIconKey]> = [
  [/\b(call|phone|text)\b/i, 'phone'],
  [/\b(email|e-mail|mail|send)\b/i, 'mail'],
  [/\b(ask|talk|meet|chat|interview|discuss)\b/i, 'chat'],
  [/\b(research|look (into|up|through|for)|find out|explore|search|compare)\b/i, 'search'],
  // What they do beats what it's about: "Volunteer a shift at the art center" is work.
  [/\b(job|work|shift|volunteer|internship|career|employer)\b/i, 'briefcase'],
  [/\b(photo|picture|photograph|film|video)\b/i, 'camera'],
  [/\b(paint|painting|draw|sketch|art|design|build|make|create)\b/i, 'palette'],
  [/\b(write|essay|journal|reflect|draft|story)\b/i, 'pen'],
  [/\b(resume|cv|form|application|apply|document|portfolio)\b/i, 'file'],
  [/\b(read|study|learn|book|practice|course|class)\b/i, 'book'],
  [/\b(college|school|campus|degree|graduate|fafsa|sat|act)\b/i, 'school'],
  [/\b(visit|tour|go to|trip|travel|fair)\b/i, 'place'],
  [/\b(budget|save|saving|money|pay|cost|scholarship|\$)/i, 'money'],
  [/\b(schedule|book|deadline|date|appointment|calendar)\b/i, 'calendar'],
  [/\b(team|friends|family|mentor|coach|group|people)\b/i, 'people'],
  [/\b(present|speech|pitch|perform|record)\b/i, 'mic'],
  [/\b(decide|choose|pick|idea|plan|brainstorm)\b/i, 'idea'],
  [/\b(list|gather|collect|pack)\b/i, 'list'],
]

/** The mark a new step gets from its title (PN-21); sparkles when no word fits. */
export function guessStepIcon(title: string): StepIconKey {
  const text = title.trim()
  return RULES.find(([pattern]) => pattern.test(text))?.[1] || 'sparkles'
}

export const stepIconOf = (key?: string | null) => STEP_ICONS.find((item) => item.key === key)?.icon

/** The step's own mark when it has one, else its kind's. */
export function stepIcon(step: Pick<Step, 'type' | 'config'>, fallback: React.ElementType): React.ElementType {
  const key = step.type === 'step' ? (step.config as { icon?: string | null }).icon : null
  return stepIconOf(key) || fallback
}

/** A step's mark by its key; sparkles when it has none. */
export function StepIconMark({ icon, size, strokeWidth }: { icon?: string | null; size: number; strokeWidth?: number }) {
  return React.createElement(stepIconOf(icon) || Sparkles, { size, strokeWidth, 'aria-hidden': true })
}
