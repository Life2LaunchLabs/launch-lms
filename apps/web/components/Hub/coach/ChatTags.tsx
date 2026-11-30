'use client'

import { useState } from 'react'
import { Tag, X } from '@phosphor-icons/react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { tr } from '@/lib/tr'
import { getCoachContexts, type CoachContext } from '@services/hub/coachRooms'
import { ContextMark } from './CoachRooms'

/** The tags after turning one on or off, kept in the order they were added. */
export function toggledTags(current: string[], key: string): string[] {
  return current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
}

/**
 * CN-73: a chat's tags. Each tag is a context whose Coach room lists the chat; tagging never moves it, and a chat with
 * no tags is Unfiled. ``onChange`` saves the whole set.
 */
export default function ChatTags({ orgId, token, tags, disabled, onChange }: {
  orgId?: number
  token?: string
  tags: CoachContext[]
  disabled?: boolean
  onChange: (keys: string[]) => Promise<void> | void // eslint-disable-line no-unused-vars
}) {
  const [options, setOptions] = useState<CoachContext[] | null>(null)
  const [failed, setFailed] = useState(false)
  const keys = tags.map((tag) => tag.key)
  const load = (open: boolean) => {
    if (!open || options || !orgId || !token) return
    setFailed(false)
    getCoachContexts(orgId, token).then(setOptions).catch(() => setFailed(true))
  }
  return <div role="group" aria-label={tr('coach.tags.tags', 'Where this chat is kept')} className="flex flex-wrap items-center gap-1.5">
    {tags.map((tag) => <span key={tag.key} className="flex h-8 max-w-full items-center gap-1.5 rounded-full border border-border bg-background py-1 pl-1 pr-1 text-[13px] font-semibold">
      <ContextMark kind={tag.kind} size="h-6 w-6" />
      <span className="truncate">{tag.label}</span>
      <button type="button" disabled={disabled} onClick={() => onChange(keys.filter((key) => key !== tag.key))} aria-label={tr('coach.tags.untag', 'Stop keeping this chat with {{label}}', { label: tag.label })}
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"><X size={12} weight="bold" /></button>
    </span>)}
    <DropdownMenu onOpenChange={load}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button type="button" className="flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-[13px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50">
          <Tag size={14} aria-hidden="true" />{tags.length ? tr('coach.tags.tag_another', 'Tag') : tr('coach.tags.tag_a_plan_or_portfolio', 'Tag a plan or portfolio')}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{tr('coach.tags.keep_with', 'Also list this chat in the Coach room of')}</DropdownMenuLabel>
        {failed ? <p className="px-2 py-2 text-sm text-destructive">{tr('coach.tags.could_not_load', 'Couldn’t load your plans. Try again.')}</p>
          : !options ? <p className="px-2 py-2 text-sm text-muted-foreground" role="status">{tr('coach.tags.loading', 'Loading…')}</p>
          : options.map((option) => <DropdownMenuCheckboxItem key={option.key} checked={keys.includes(option.key)} onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => onChange(toggledTags(keys, option.key))} className="gap-2">
            <ContextMark kind={option.kind} size="h-6 w-6" /><span className="min-w-0 flex-1 truncate">{option.label}</span>
          </DropdownMenuCheckboxItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
}
