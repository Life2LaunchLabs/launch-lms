'use client'

import React from 'react'
import useSWR from 'swr'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { connectApi, connectKeys } from '@services/connect/connect'
import type { PersonSummary } from '@services/goals/types'
import { userToken } from './tags'

/**
 * TH-11 mentions in a plain composer (CN-120): typing @ offers the people who read the room you're writing in, found by
 * name as you type. Choosing one writes "@Name" in the box and sends it as a mention of them.
 */

/** How many people the menu shows at once. */
export const MENTION_SHOWN = 6

/** The "@word" being typed just before the caret, if any: where it starts and what's typed after the @. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const match = text.slice(0, caret).match(/(^|\s)@([^\s@]*)$/)
  return match ? { start: caret - match[2].length - 1, query: match[2] } : null
}

/** The people whose name or username matches, those starting with it first. */
export function matchPeople(people: PersonSummary[], query: string): PersonSummary[] {
  const needle = query.trim().toLowerCase()
  const words = (person: PersonSummary) => [person.name, person.username].join(' ').toLowerCase()
  const starts = (person: PersonSummary) => words(person).split(/\s+/).some((word) => word.startsWith(needle))
  const found = needle ? people.filter((person) => words(person).includes(needle)) : people
  return [...found.filter(starts), ...found.filter((person) => !starts(person))].slice(0, MENTION_SHOWN)
}

/** The text with "@word" before the caret replaced by "@Name ", and where the caret goes after it. */
export function insertMention(text: string, caret: number, start: number, person: PersonSummary): { text: string; caret: number } {
  const spaced = /^\s/.test(text.slice(caret))
  const name = `@${person.name}${spaced ? '' : ' '}`
  return { text: text.slice(0, start) + name + text.slice(caret), caret: start + name.length + (spaced ? 1 : 0) }
}

/** What's sent: each "@Name" of someone picked becomes their mention (longest names first, so "@Ana Ruiz" beats "@Ana"). */
export function mentionBody(text: string, picked: PersonSummary[]): string {
  let body = text
  for (const person of [...picked].sort((a, b) => b.name.length - a.name.length)) {
    if (!person.user_uuid) continue
    const escaped = person.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    body = body.replace(new RegExp(`(^|[^\\w])@${escaped}(?![\\w])`, 'g'), (_, before) => `${before}${userToken(person.user_uuid!)}`)
  }
  return body.trim()
}

/** The people who can be mentioned in a room (and topic) of a thread. */
export function useMentionable(conversationUuid: string | null | undefined, token: string | undefined, room?: string | null, topic?: string | null) {
  const { data } = useSWR(token && conversationUuid ? connectKeys.mentionable(conversationUuid, room, topic) : null,
    () => connectApi.mentionable(conversationUuid!, token, room, topic), { revalidateOnFocus: false, shouldRetryOnError: false })
  return data || []
}

/**
 * @ for a plain textarea: give it the people, the draft and the box; spread `inputProps` on the textarea, call `onKeyDown`
 * first in its own (it says whether it used the key), put `menu` just above the box, and send `toBody(draft)`.
 */
export function useMentionInput({ people, value, setValue, input }: {
  people: PersonSummary[]
  value: string
  setValue: (value: string) => void // eslint-disable-line no-unused-vars
  input: React.RefObject<HTMLTextAreaElement | null>
}) {
  const [caret, setCaret] = React.useState<number | null>(null)
  const [active, setActive] = React.useState(0)
  const [closed, setClosed] = React.useState<string | null>(null)
  const [picked, setPicked] = React.useState<PersonSummary[]>([])
  const placeCaret = React.useRef<number | null>(null)
  // After choosing someone the caret goes right after their name, before anything else is typed.
  React.useLayoutEffect(() => {
    if (placeCaret.current === null || !input.current) return
    input.current.setSelectionRange(placeCaret.current, placeCaret.current)
    placeCaret.current = null
  }, [value, input])
  const id = React.useId()
  const typing = caret === null ? null : mentionQuery(value, caret)
  const options = typing ? matchPeople(people, typing.query) : []
  const open = Boolean(typing && options.length && closed !== `${typing.start}:${typing.query}`)
  const current = Math.min(active, Math.max(options.length - 1, 0))

  const track = () => { setCaret(input.current?.selectionStart ?? null); setActive(0) }
  const pick = (person: PersonSummary) => {
    if (!typing || caret === null) return
    const next = insertMention(value, caret, typing.start, person)
    setValue(next.text)
    setPicked((list) => list.some((item) => item.user_uuid === person.user_uuid) ? list : [...list, person])
    setCaret(null)
    placeCaret.current = next.caret
    input.current?.focus()
  }
  /** Mention someone without typing, as Reply does: "@Name " at the start of the draft. */
  const add = (person: PersonSummary) => {
    setPicked((list) => list.some((item) => item.user_uuid === person.user_uuid) ? list : [...list, person])
    setValue(`@${person.name} ${value}`)
  }
  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open) return false
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
      return true
    }
    if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); pick(options[current]); return true }
    if (event.key === 'Escape') { event.preventDefault(); if (typing) setClosed(`${typing.start}:${typing.query}`); return true }
    return false
  }
  const optionId = (index: number) => `${id}-option-${index}`
  const inputProps = {
    // Still a textbox (its name and role stay what people and tests know it by), pointing at the list while it's open.
    'aria-autocomplete': 'list' as const, 'aria-controls': open ? id : undefined,
    'aria-activedescendant': open ? optionId(current) : undefined,
    onSelect: track, onClick: track, onKeyUp: (event: React.KeyboardEvent) => { if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(event.key) || !open) track() },
  }
  const menu = open ? <MentionMenu id={id} options={options} active={current} optionId={optionId} onPick={pick} onHover={setActive} /> : null
  return { menu, inputProps, onKeyDown, add, toBody: (text: string) => mentionBody(text, picked), reset: () => setPicked([]) }
}

/** The people offered for @, above the composer. */
export function MentionMenu({ id, options, active, optionId, onPick, onHover }: {
  id: string
  options: PersonSummary[]
  active: number
  optionId: (index: number) => string // eslint-disable-line no-unused-vars
  onPick: (person: PersonSummary) => void // eslint-disable-line no-unused-vars
  onHover: (index: number) => void // eslint-disable-line no-unused-vars
}) {
  return <div className="absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-2xl border border-border bg-popover p-1 text-popover-foreground shadow-lg" data-mention-menu="">
    <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted-foreground">{tr('connect.mentions.who_reads', 'People who read this room')}</p>
    <ul id={id} role="listbox" aria-label={tr('connect.mentions.mention', 'Mention someone')}>
      {options.map((person, index) => <li key={person.user_uuid || person.id} id={optionId(index)} role="option" aria-selected={index === active}
        onMouseDown={(event) => { event.preventDefault(); onPick(person) }} onMouseEnter={() => onHover(index)}
        className={cn('flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm', index === active && 'bg-muted')}>
        <PersonAvatar user={person as any} size="sm" />
        <span className="min-w-0 flex-1 truncate">{person.name}</span>
        <span className="shrink-0 truncate text-xs text-muted-foreground">@{person.username}</span>
      </li>)}
    </ul>
  </div>
}
