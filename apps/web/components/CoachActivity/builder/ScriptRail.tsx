'use client'

import { ChatCircleText, GraduationCap, Plus, Sparkle } from '@phosphor-icons/react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { BeatRow } from '@components/Hub/library'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import type { ScriptBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'

type Kind = ScriptBeat['kind']

/** The three beat kinds Add a beat offers (CH-71). */
export const beatKinds = (): { kind: Kind; label: string; hint: string; icon: ReactNode }[] => [
  { kind: 'moment', label: tr('coach.builder.kind_moment', 'Moment'), hint: tr('coach.builder.kind_moment_hint', 'A full-screen start, celebration or end'), icon: <Sparkle size={18} weight="fill" /> },
  { kind: 'teach', label: tr('coach.builder.kind_teach', 'Teach'), hint: tr('coach.builder.kind_teach_hint', 'Coach explains one idea, with a picture or video if you like'), icon: <GraduationCap size={18} weight="bold" /> },
  { kind: 'ask', label: tr('coach.builder.kind_ask', 'Ask'), hint: tr('coach.builder.kind_ask_hint', 'Coach asks one question with a card to answer it'), icon: <ChatCircleText size={18} weight="bold" /> },
]

/**
 * The script (CH-70): every beat top to bottom by its icon and title only. Drag a beat to move it; the beat's menu also
 * moves, copies and removes it, for keyboards.
 */
export default function ScriptRail({ beats, selected, onSelect, onMove, onAdd }: {
  beats: ScriptBeat[]
  selected: number
  onSelect: (index: number) => void // eslint-disable-line no-unused-vars
  onMove: (from: number, to: number) => void // eslint-disable-line no-unused-vars
  onAdd: (kind: Kind) => void // eslint-disable-line no-unused-vars
}) {
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const drop = (event: DragEvent, index: number) => {
    event.preventDefault()
    if (dragging !== null) onMove(dragging, index)
    setDragging(null)
    setOver(null)
  }
  return <nav aria-label={tr('coach.builder.script', 'Script')} className="flex flex-col gap-1">
    <h2 className="px-2 pb-2 text-[20px] font-bold tracking-[-0.02em]">{tr('coach.builder.script', 'Script')}</h2>
    <ol className="flex flex-col gap-1">
      {beats.map((beat, index) => <li key={beat.id} draggable onDragStart={() => setDragging(index)} onDragEnd={() => { setDragging(null); setOver(null) }}
        onDragOver={(event) => { event.preventDefault(); setOver(index) }} onDrop={(event) => drop(event, index)}
        className={`rounded-xl ${dragging === index ? 'opacity-50' : ''} ${over === index && dragging !== null && dragging !== index ? 'ring-2 ring-brand/50' : ''}`}>
        <BeatRow kind={beat.kind} title={beat.title || tr('coach.builder.untitled_beat', 'Untitled beat')} selected={index === selected} onSelect={() => onSelect(index)} />
      </li>)}
    </ol>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="mt-1 flex items-center gap-3 rounded-xl px-2 py-2 text-left text-[15px] font-medium text-brand hover:bg-foreground/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          <span aria-hidden="true" className="grid size-[30px] place-items-center rounded-lg border border-dashed border-muted-foreground/60 text-foreground"><Plus size={16} weight="bold" /></span>
          {tr('coach.builder.add_beat', 'Add a beat')}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {beatKinds().map((option) => <DropdownMenuItem key={option.kind} onSelect={() => onAdd(option.kind)} className="flex items-start gap-3 py-2">
          <span aria-hidden="true" className="mt-0.5 grid size-[30px] shrink-0 place-items-center rounded-lg bg-foreground/[0.06]">{option.icon}</span>
          <span><b className="block text-[15px] font-semibold">{option.label}</b><span className="text-[13px] text-muted-foreground">{option.hint}</span></span>
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </nav>
}
