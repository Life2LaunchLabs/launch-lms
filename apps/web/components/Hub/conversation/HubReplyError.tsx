'use client'

import { ArrowClockwise } from '@phosphor-icons/react'
import { isReplyFailure } from './advisorError'

import { tr } from '@/lib/tr'

/** An error in Coach's thread. When Coach couldn't answer it says so and offers to try again (CH-36). */
export default function HubReplyError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const retry = isReplyFailure(message)
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert" data-reply-error>
    <span className="min-w-0 flex-1">{message}</span>
    {retry ? <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-destructive/40 bg-background px-3 py-1.5 text-[13px] font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
      <ArrowClockwise size={14} weight="bold" aria-hidden="true" />{tr('coach.try_again', 'Try again')}
    </button> : null}
  </div>
}
