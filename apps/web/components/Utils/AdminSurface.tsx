'use client'

import { useEffect } from 'react'

/**
 * Marks <html> with data-surface="admin" while mounted, so the admin dark-mode
 * palette in styles/admin-dark.css applies to admin pages and to the dialogs
 * and menus they portal into <body>.
 *
 * The organization's theme colors belong to the admin side only (DEV-351): with `orgColors` (the default) <html>
 * also carries data-org-colors, and styles/looks.css lets the org's color win over the look there. Onboarding uses
 * the admin palette but stays in Launch, so it leaves the org's colors out.
 */
export default function AdminSurface({ orgColors = true }: { orgColors?: boolean }) {
  useEffect(() => {
    const root = document.documentElement
    root.dataset.surface = 'admin'
    if (orgColors) root.dataset.orgColors = ''
    return () => {
      delete root.dataset.surface
      delete root.dataset.orgColors
    }
  }, [orgColors])

  return null
}
