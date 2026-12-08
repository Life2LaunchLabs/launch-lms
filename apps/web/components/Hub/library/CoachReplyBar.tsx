'use client'

import { PaperPlaneTilt } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { tr } from '@/lib/tr'

/** Where the learner types their own answer instead of picking one (D-15, CH-12). */
export function CoachReplyBar({ onSend, placeholder, disabled = false, label, autoFocus = false, onTyping }: {
  onSend: (text: string) => void // eslint-disable-line no-unused-vars
  /** Whether the box has focus, so a full-screen page can fit itself above the phone keyboard. */
  onTyping?: (typing: boolean) => void // eslint-disable-line no-unused-vars
  placeholder?: string
  disabled?: boolean
  label?: string
  autoFocus?: boolean
}) {
  const [value, setValue] = useState('')
  const text = value.trim()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!text || disabled) return
    onSend(text)
    setValue('')
  }
  const hint = placeholder || tr('coach.reply_bar.placeholder', 'Or type your own')
  return <form onSubmit={submit} data-coach-reply-bar
    className="flex w-full items-center gap-2 rounded-full border-[1.5px] border-border bg-card py-1.5 pl-[18px] pr-1.5 focus-within:border-brand">
    <input value={value} onChange={(event) => setValue(event.target.value)} placeholder={hint} aria-label={label || hint} disabled={disabled} autoFocus={autoFocus}
      onFocus={() => onTyping?.(true)} onBlur={() => onTyping?.(false)}
      className="min-w-0 flex-1 bg-transparent text-[15px] leading-[22px] tracking-[-0.02em] text-foreground outline-none placeholder:text-muted-foreground" />
    <button type="submit" disabled={disabled || !text} aria-label={tr('coach.reply_bar.send', 'Send')}
      className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white transition-opacity disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
      <PaperPlaneTilt size={18} weight="bold" aria-hidden="true" />
    </button>
  </form>
}
