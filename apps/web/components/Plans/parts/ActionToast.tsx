'use client'

import toast from 'react-hot-toast'
import { Check } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'

/** D-8 Toast with one action: a brief confirmation after you come back to where you were, with one action (View). */
export function ActionToast({ message, actionLabel, onAction, className }: { message: string; actionLabel?: string; onAction?: () => void; className?: string }) {
  return <div role="status" className={cn('inline-flex max-w-[calc(100vw-32px)] items-center gap-3 rounded-[14px] bg-foreground py-3 pl-4 pr-3 text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-card shadow-[0_6px_16px_rgba(0,0,0,0.18)]', className)}>
    <Check size={24} weight="bold" className="shrink-0" aria-hidden="true" />
    <span className="min-w-0 flex-1">{message}</span>
    {actionLabel && onAction ? <button type="button" onClick={onAction} className="shrink-0 rounded-md px-1 text-brand-soft underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-soft">{actionLabel}</button> : null}
  </div>
}

/** Shows an ActionToast through the app's toaster; the action closes it. */
export function showActionToast(message: string, action?: { label: string; onClick: () => void }) {
  return toast.custom((shown) => <ActionToast message={message} actionLabel={action?.label} onAction={action ? () => { toast.dismiss(shown.id); action.onClick() } : undefined} />, { duration: 5000 })
}
