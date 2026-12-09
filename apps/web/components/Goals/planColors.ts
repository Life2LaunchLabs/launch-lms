import type { CSSProperties } from 'react'

/**
 * A plan's color, as the set of shades the learner UI paints with. Each color has a
 * bright face (path nodes, buttons), a darker edge under it (the pressable underside),
 * a deeper header shade that keeps small white text readable, and an accent for text
 * on the page in each theme.
 */
export type PlanPalette = {
  key: string
  label: string
  face: string
  edge: string
  /** Text or icons on ``face``. */
  faceInk: string
  deep: string
  deepEdge: string
  /** Text on ``deep`` (the plan header card). */
  deepInk: string
  accentDark: string
  accentLight: string
}

const palette = (key: string, label: string, face: string, edge: string, faceInk: string, deep: string, deepEdge: string, deepInk: string, accentDark: string, accentLight: string): PlanPalette =>
  ({ key, label, face, edge, faceInk, deep, deepEdge, deepInk, accentDark, accentLight })

/**
 * The brand colorways (DEV-351): Explore, Build, Care and Create, each a light, mid and deep shade, plus brand blue.
 * Keys stay the stored ones (plans and goals keep their color), each now naming a colorway.
 */
export const PLAN_PALETTES: PlanPalette[] = [
  palette('violet', 'Explore', '#8A38F5', '#6A1FD0', '#FFFFFF', '#2A1654', '#170B33', '#FFFFFF', '#B98BFF', '#7A2BE0'),
  palette('lime', 'Build', '#1FAF73', '#158553', '#06291A', '#0C462E', '#072B1C', '#FFFFFF', '#74CDA8', '#137A4F'),
  palette('pink', 'Care', '#D149AF', '#A3338A', '#FFFFFF', '#541D33', '#35101F', '#FFFFFF', '#E28ECC', '#AE3391'),
  palette('teal', 'Create', '#1BA6C4', '#147E95', '#05252C', '#0B424E', '#062830', '#FFFFFF', '#72C8DA', '#127A91'),
  palette('blue', 'Blue', '#0067D0', '#004E9E', '#FFFFFF', '#081487', '#050C55', '#FFFFFF', '#5AA7F0', '#0067D0'),
]

/** Keys of the colors before the brand colorways, and the colorway each now shows. */
const RETIRED: Record<string, string> = { amber: 'pink', orange: 'pink', sky: 'teal' }

/** Plan colors are stored per browser as a face hex; these are the faces of earlier palettes. */
const LEGACY: Record<string, string> = {
  '#7c3aed': 'violet', '#0f9f9a': 'teal', '#d97706': 'amber', '#2563eb': 'blue',
  '#db2777': 'pink', '#65a30d': 'lime', '#dc2626': 'orange', '#0891b2': 'sky',
  '#8b5cf6': 'violet', '#13b3a4': 'teal', '#f5a524': 'amber', '#4c8dff': 'blue',
  '#ec4f9a': 'pink', '#7cc423': 'lime', '#e8642c': 'orange', '#2cb5e0': 'sky',
}

export const PLAN_COLORS = PLAN_PALETTES.map((item) => item.face)

export function planPalette(color?: string | null): PlanPalette {
  const value = String(color || '').toLowerCase()
  const key = RETIRED[LEGACY[value] || value] || LEGACY[value] || value
  return PLAN_PALETTES.find((item) => item.face.toLowerCase() === value || item.key === key) || PLAN_PALETTES[0]
}

/**
 * CSS variables for a plan's color, set on the element that scopes it. Components and
 * classes read ``--plan-*``; ``--plan-accent`` resolves per theme in globals.css.
 */
export function planVars(color?: string | null): CSSProperties {
  const p = planPalette(color)
  return {
    '--plan-face': p.face, '--plan-edge': p.edge, '--plan-face-ink': p.faceInk,
    '--plan-deep': p.deep, '--plan-deep-edge': p.deepEdge, '--plan-deep-ink': p.deepInk,
    '--plan-accent-dark': p.accentDark, '--plan-accent-light': p.accentLight,
  } as CSSProperties
}
