import { describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ActivityOption, ActivityTile, COACH_EMOTES, CoachAvatarProvider, CoachEdgePeek, CoachFace, coachFaceSrc, CoachFollowUpChip,
  CoachLine, CoachReplyBar, CoachTip, COACH_STYLES, coachFacesFor, DEFAULT_COACH_SETS, missingRequiredEmotes, OPTIONAL_EMOTES, REQUIRED_EMOTES, styleForSurface,
} from '@components/Hub/library'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const faces = { idle: '/u/idle.png', talk: '/u/talk.png', thinking: '/u/thinking.png', cheer: '/u/cheer.png', oops: '/u/oops.png' }
const fullSet = { dark: faces }

describe('D-9 Coach face, default art pack (the acorn, DEV-352)', () => {
  test('the default pack has an image in the app for each of the eight emotes, in both styles', () => {
    expect([...COACH_EMOTES]).toEqual(['idle', 'talk', 'thinking', 'cheer', 'oops', 'hello', 'curious', 'proud'])
    for (const style of COACH_STYLES) for (const emote of COACH_EMOTES) expect(existsSync(join(process.cwd(), 'public', DEFAULT_COACH_SETS[style][emote]))).toBe(true)
  })

  test('CH-50 Coach shows the default art pack when no avatar set is turned on', () => {
    expect(coachFaceSrc('cheer', null)).toBe('/images/coach/default/dark/cheer.svg')
    expect(renderToStaticMarkup(<CoachFace emote="thinking" size={44} />)).toContain('src="/images/coach/default/light/thinking.svg"')
  })

  test('DEV-352 the style follows the look: light faces on its dark side, dark faces on its light side', () => {
    expect(styleForSurface(true)).toBe('light')
    expect(styleForSurface(false)).toBe('dark')
    expect(coachFaceSrc('oops', null, 'light')).toBe('/images/coach/default/light/oops.svg')
    expect(coachFaceSrc('oops', null, 'dark')).toBe('/images/coach/default/dark/oops.svg')
    expect(renderToStaticMarkup(<CoachFace emote="cheer" tone="dark" />)).toContain('src="/images/coach/default/dark/cheer.svg"')
  })

  test('DEV-352 a set shows the style asked for, else its own other style, never the acorn mixed in', () => {
    const both = { dark: faces, light: { ...faces, idle: '/u/light-idle.png' } }
    expect(coachFaceSrc('idle', both, 'light')).toBe('/u/light-idle.png')
    expect(coachFaceSrc('idle', both, 'dark')).toBe('/u/idle.png')
    expect(coachFaceSrc('idle', fullSet, 'light')).toBe('/u/idle.png')
    expect(coachFacesFor({ light: { idle: '/u/x.png' } }, 'light')).toEqual(DEFAULT_COACH_SETS.light)
  })

  test('CH-51 a set missing a required emote is not used; the default pack shows instead', () => {
    const noOops: Partial<typeof faces> = { ...faces }
    delete noOops.oops
    expect(missingRequiredEmotes(noOops)).toEqual(['oops'])
    expect(coachFaceSrc('talk', { dark: noOops })).toBe('/images/coach/default/dark/talk.svg')
  })

  test('CH-51 an optional emote the set leaves out shows the set’s own idle', () => {
    expect(REQUIRED_EMOTES.length + OPTIONAL_EMOTES.length).toBe(8)
    expect(coachFaceSrc('proud', fullSet)).toBe('/u/idle.png')
    expect(coachFaceSrc('cheer', fullSet)).toBe('/u/cheer.png')
    const html = renderToStaticMarkup(<CoachAvatarProvider set={fullSet}><CoachFace emote="hello" /></CoachAvatarProvider>)
    expect(html).toContain('src="/u/idle.png"')
  })

  test('an unknown emote from Coach falls back to idle', () => {
    expect(coachFaceSrc('grumpy', null)).toBe('/images/coach/default/dark/idle.svg')
  })

  test('the face is decoration unless it is given a label', () => {
    expect(renderToStaticMarkup(<CoachFace />)).toContain('aria-hidden="true"')
    expect(renderToStaticMarkup(<CoachFace label="Coach" />)).toContain('alt="Coach"')
  })
})

describe('D-10 to D-15 Coach parts', () => {
  test('D-10 a Coach line, with or without a tail', () => {
    expect(renderToStaticMarkup(<CoachLine tail>Hey! I’m Coach.</CoachLine>)).toContain('<svg')
    expect(renderToStaticMarkup(<CoachLine>Hey! I’m Coach.</CoachLine>)).not.toContain('<svg')
  })

  test('D-11 a tip says its line, points at its target and offers Tell me more and dismiss', () => {
    const html = renderToStaticMarkup(<CoachTip text="Start here." pointer="down-end" onMore={() => {}} onDismiss={() => {}} />)
    expect(text(html)).toContain('Start here. Tell me more')
    expect(html).toContain('data-pointer="down-end"')
    expect(html).toContain('aria-label="Dismiss tip"')
    expect(html).toContain('role="status"')
  })

  test('D-12 the edge peek shows the face and a grip, with a dot when Coach has something', () => {
    expect(renderToStaticMarkup(<CoachEdgePeek label="Open Coach" />)).not.toContain('data-new')
    const html = renderToStaticMarkup(<CoachEdgePeek hasNew label="Open Coach, Coach has something for you" />)
    expect(html).toContain('data-new="true"')
    expect(html).toContain('data-coach-emote="talk"')
  })

  test('D-13 a follow-up chip is a button with its words', () => {
    expect(text(renderToStaticMarkup(<CoachFollowUpChip label="Why does this matter?" />))).toBe('Why does this matter?')
  })

  test('D-14 options and tiles say whether they are picked', () => {
    expect(renderToStaticMarkup(<ActivityOption label="High school" selected />)).toContain('aria-checked="true"')
    expect(renderToStaticMarkup(<ActivityOption label="High school" faded />)).toContain('aria-disabled="true"')
    expect(renderToStaticMarkup(<ActivityOption label="Art" multiple />)).toContain('role="checkbox"')
    expect(renderToStaticMarkup(<ActivityTile label="Drawing" selected />)).toContain('aria-checked="true"')
  })

  test('D-15 the reply bar has a labelled field and a send button that starts disabled', () => {
    const html = renderToStaticMarkup(<CoachReplyBar onSend={() => {}} />)
    expect(html).toContain('placeholder="Or type your own"')
    expect(html).toContain('<button type="submit" disabled=""')
  })
})
