import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { tagStart } from '@components/Connect/workspace/composerParts'
import { MentionMenu, insertMention, matchPeople, mentionBody, mentionQuery } from '@components/Connect/workspace/mentions'

const cody = { id: 5, user_uuid: 'user_5', username: 'coach', name: 'Cody Coach' }
const ana = { id: 8, user_uuid: 'user_8', username: 'ana', name: 'Ana' }
const anaRuiz = { id: 9, user_uuid: 'user_9', username: 'aruiz', name: 'Ana Ruiz' }
const pat = { id: 7, user_uuid: 'user_7', username: 'parent', name: 'Pat Parent' }

describe('CN-120 typing @ offers the people who read the room, found by name as you type', () => {
  test('@ at the start of a word opens it; an email address does not', () => {
    expect(mentionQuery('Hi @Co', 6)).toEqual({ start: 3, query: 'Co' })
    expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' })
    expect(mentionQuery('mail me at pat@example.org', 26)).toBe(null)
    expect(mentionQuery('@Cody done', 10)).toBe(null)
  })

  test('only the people given (the room’s readers) are offered, those whose names start with it first', () => {
    const room = [pat, cody, ana]
    expect(matchPeople(room, '').map((person) => person.id)).toEqual([7, 5, 8])
    expect(matchPeople(room, 'co').map((person) => person.id)).toEqual([5])
    expect(matchPeople(room, 'par').map((person) => person.id)).toEqual([7])
    expect(matchPeople(room, 'zed')).toEqual([])
    // Someone who doesn't read the room is never there to find.
    expect(matchPeople(room, 'ruiz')).toEqual([])
  })

  test('choosing one writes their name in the box and sends it as a mention of them', () => {
    expect(insertMention('Hi @Co thanks', 6, 3, cody)).toEqual({ text: 'Hi @Cody Coach thanks', caret: 15 })
    expect(insertMention('Hi @Co', 6, 3, cody)).toEqual({ text: 'Hi @Cody Coach ', caret: 15 })
    expect(mentionBody('Hi @Cody Coach thanks', [cody])).toBe('Hi <user:user_5> thanks')
    expect(mentionBody('@Ana Ruiz and @Ana', [ana, anaRuiz])).toBe('<user:user_9> and <user:user_8>')
    // A name typed without choosing it stays plain text.
    expect(mentionBody('Ask @Pat Parent', [cody])).toBe('Ask @Pat Parent')
  })

  test('the menu lists each person with their handle, the active one selected', () => {
    const html = renderToStaticMarkup(<MentionMenu id="m" options={[cody, pat]} active={1} optionId={(index) => `m-${index}`} onPick={() => {}} onHover={() => {}} />)
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    expect(text).toContain('People who read this room')
    expect(text).toContain('Cody Coach @coach')
    expect(html).toContain('role="listbox"')
    expect(html).toContain('id="m-1" role="option" aria-selected="true"')
  })
})

describe('CN-120 in a chat or group thread, a bare @ offers the people who read the room at once', () => {
  test('@ alone at the start of a word opens the people list, before any letter is typed', () => {
    expect(tagStart('@')).toEqual({ char: '@', typed: '' })
    expect(tagStart('Hi @')).toEqual({ char: '@', typed: '' })
    expect(tagStart('Hi @')).toEqual({ char: '@', typed: '' })
    expect(tagStart('Hi @R')).toEqual({ char: '@', typed: 'R' })
  })

  test('an email address, a second @ or an @ in the middle of a word opens nothing; / still opens plans', () => {
    expect(tagStart('pat@')).toBe(null)
    expect(tagStart('pat@e')).toBe(null)
    expect(tagStart('@@')).toBe(null)
    expect(tagStart('Hi /')).toEqual({ char: '/', typed: '' })
    expect(tagStart('and/')).toBe(null)
  })
})
