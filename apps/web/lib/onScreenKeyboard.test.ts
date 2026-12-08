import { test } from 'node:test'
import assert from 'node:assert/strict'

import { keyboardIsOpen, KEYBOARD_MIN_HEIGHT } from './onScreenKeyboard.ts'

test('moment pages: a visible area much shorter than the tallest seen while typing is the keyboard', () => {
  assert.equal(keyboardIsOpen(844, 500, true), true)
})

test('moment pages: a toolbar sliding away is not the keyboard', () => {
  assert.equal(keyboardIsOpen(844, 844 - KEYBOARD_MIN_HEIGHT + 20, true), false)
})

test('moment pages: no field being typed in means no keyboard, whatever the height', () => {
  assert.equal(keyboardIsOpen(844, 300, false), false)
})
