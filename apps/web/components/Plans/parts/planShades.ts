// The plan's color as the parts paint it (D-1 to D-4). Inside an element carrying planVars() the plan's
// own shades apply; anywhere else they fall back to the org brand, as the library's brand default does.
export const PLAN_FACE = 'var(--plan-face,hsl(var(--brand)))'
export const PLAN_EDGE = 'var(--plan-edge,color-mix(in srgb,hsl(var(--brand)) 76%,#000))'
export const PLAN_FACE_INK = 'var(--plan-face-ink,hsl(var(--card)))'
export const PLAN_ACCENT = 'var(--plan-accent,hsl(var(--brand)))'
/** The soft tint behind an icon (the library's brand-soft), mixed from the plan's face so it follows the theme. */
export const PLAN_SOFT = 'color-mix(in srgb,var(--plan-face,hsl(var(--brand))) 13%,hsl(var(--card)))'

/** The darker underside of a solid shade, for the pressable look (good, late, ask). */
export const edgeOf = (token: string) => `color-mix(in srgb,hsl(var(--${token})) 76%,#000)`
