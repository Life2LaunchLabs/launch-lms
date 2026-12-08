'use client'

import React from 'react'

/** A visible area this much shorter than the tallest seen means an on-screen keyboard, not a toolbar sliding away. */
export const KEYBOARD_MIN_HEIGHT = 150

export type VisibleArea = { open: boolean; height: number | null; top: number }

/**
 * Whether the on-screen keyboard is up, from the visible height now and the tallest visible height seen at this
 * width. Comparing with the tallest seen works whether the browser shrinks the page for the keyboard (older Android)
 * or only the visual viewport (iOS, current Chrome). Only counts while someone is typing in a field.
 */
export function keyboardIsOpen(tallest: number, visible: number, typing: boolean): boolean {
  return typing && tallest - visible > KEYBOARD_MIN_HEIGHT
}

/**
 * Moment pages (full-screen Coach screens) fit themselves to what is visible above the keyboard while a field is
 * being typed in, so Coach's line never ends up behind it. Returns the visible height and its offset from the top of
 * the page while the keyboard is up; ``height`` is null otherwise.
 */
export function useOnScreenKeyboard(typing: boolean): VisibleArea {
  const [area, setArea] = React.useState<VisibleArea>({ open: false, height: null, top: 0 })
  const tallest = React.useRef({ width: 0, height: 0 })

  React.useEffect(() => {
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null
    if (!viewport) return
    const measure = () => {
      const width = Math.round(viewport.width)
      // A new width (rotation, window resize) starts a new baseline.
      if (width !== tallest.current.width) tallest.current = { width, height: 0 }
      tallest.current.height = Math.max(tallest.current.height, viewport.height, typing ? 0 : window.innerHeight)
      const open = keyboardIsOpen(tallest.current.height, viewport.height, typing)
      setArea(open ? { open, height: Math.round(viewport.height), top: Math.round(viewport.offsetTop) } : { open: false, height: null, top: 0 })
    }
    measure()
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
    return () => {
      viewport.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
    }
  }, [typing])

  return area
}
