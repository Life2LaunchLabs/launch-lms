/** When a chat last moved, short: a time today, a weekday this week, else a date. */
export function chatTime(stamp?: string | null) {
  if (!stamp) return ''
  const date = new Date(stamp)
  const now = new Date()
  const days = (now.getTime() - date.getTime()) / 86_400_000
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (days < 6) return date.toLocaleDateString([], { weekday: 'short' })
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}
