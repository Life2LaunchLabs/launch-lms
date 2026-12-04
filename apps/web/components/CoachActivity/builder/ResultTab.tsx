'use client'

import { Check, DotsSixVertical, DotsThree, PencilSimple, Plus } from '@phosphor-icons/react'
import { useState, type DragEvent, type KeyboardEvent } from 'react'
import { CoachFace, ResultLookPicker } from '@components/Hub/library'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import type { CoachScript, ResultCardSpec, ResultSection, ScriptAnswer } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import { ResultSectionView, answerKinds, sampleAnswers } from '../result/ResultCard'
import { SelectField, SidebarHeading, TextField } from './fields'
import { LOOKS, QUOTABLE, cardTypeLabel, moveSection, newSection, withAnswer } from './script'

const ANSWER_DRAG = 'application/x-coach-answer'
const SECTION_DRAG = 'application/x-coach-section'

/**
 * The answers beside the result card (CH-86): each by its question and type, with a mark once it's on the card. Drag
 * one onto the card to add a section; the + adds it at the end, for keyboards and phones.
 */
export function ResultAnswers({ answers, onCard, onAdd }: { answers: ScriptAnswer[]; onCard: Set<string>; onAdd: (answer: ScriptAnswer) => void }) { // eslint-disable-line no-unused-vars
  return <section aria-labelledby="result-answers" className="flex flex-col gap-1">
    <div className="px-2 pb-2">
      <h2 id="result-answers" className="text-[18px] font-bold tracking-[-0.02em]">{tr('coach.builder.answers', 'Answers')}</h2>
      <p className="text-[13px] leading-[18px] text-muted-foreground">{tr('coach.builder.answers_drag', 'Drag one onto the card')}</p>
    </div>
    {answers.length ? <ul className="flex flex-col gap-1">{answers.map((answer) => {
      const placed = onCard.has(answer.beat_id)
      return <li key={answer.beat_id} draggable onDragStart={(event) => { event.dataTransfer.setData(ANSWER_DRAG, answer.beat_id); event.dataTransfer.effectAllowed = 'copy' }}
        className={`flex cursor-grab items-start gap-2 rounded-xl px-2 py-2.5 active:cursor-grabbing ${placed ? '' : 'border border-border bg-card'}`} data-answer-row data-on-card={placed || undefined}>
        <DotsSixVertical size={14} weight="bold" className="mt-1 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        <span className={`min-w-0 flex-1 ${placed ? 'text-muted-foreground' : ''}`}>
          <span className="block text-[15px] font-medium leading-[22px] tracking-[-0.01em] [word-break:break-word]">{answer.question}</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground">{cardTypeLabel(answer.type)}</span>
        </span>
        {placed ? <Check size={16} weight="bold" className="mt-1 shrink-0 text-foreground" aria-label={tr('coach.activity.on_the_card', 'On the card')} />
          : <button type="button" onClick={() => onAdd(answer)} aria-label={tr('coach.builder.add_to_card', 'Add “{{question}}” to the card', { question: answer.question })}
            className="grid size-7 shrink-0 place-items-center rounded-full text-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand"><Plus size={16} weight="bold" aria-hidden="true" /></button>}
      </li>
    })}</ul> : <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[13px] text-muted-foreground">{tr('coach.builder.no_answers', 'Add an Ask beat and its answer shows up here.')}</p>}
  </section>
}

/**
 * The result editor is the result card itself (CH-86), always shown with sample answers. Answers dropped on it add a
 * section; sections are dragged to reorder, or moved from their menu. Selecting one opens its settings (CH-87).
 */
export function ResultCardEditor({ script, answers, selected, onSelect, onChange }: {
  script: CoachScript
  answers: ScriptAnswer[]
  selected: string | null
  onSelect: (id: string | null) => void // eslint-disable-line no-unused-vars
  onChange: (result: ResultCardSpec) => void // eslint-disable-line no-unused-vars
}) {
  const result = script.result
  const kinds = answerKinds(script)
  const samples = sampleAnswers(script)
  const byId = Object.fromEntries(answers.map((answer) => [answer.beat_id, answer]))
  const [over, setOver] = useState<number | null>(null)
  const setSections = (sections: ResultSection[]) => onChange({ ...result, sections })
  const drop = (event: DragEvent, at: number) => {
    event.preventDefault()
    setOver(null)
    const answer = byId[event.dataTransfer.getData(ANSWER_DRAG)]
    const moving = result.sections.findIndex((section) => section.id === event.dataTransfer.getData(SECTION_DRAG))
    if (answer) {
      const made = newSection(answer)
      setSections([...result.sections.slice(0, at), made, ...result.sections.slice(at)])
      onSelect(made.id)
    } else if (moving >= 0) setSections(moveSection(result.sections, moving, at))
  }
  const dragOver = (event: DragEvent, at: number) => { event.preventDefault(); setOver(at) }
  const keys = (event: KeyboardEvent, id: string) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(id) } }
  const zoneHint = tr('coach.builder.drop_hint', 'Pick some → chips · Scale → gauge · Own words → quote')
  return <div className="mx-auto flex w-full max-w-[480px] flex-col gap-4">
    <p className="text-[13px] text-muted-foreground">{tr('coach.builder.sample_answers', 'Shown with sample answers')}</p>
    <div className="overflow-hidden rounded-[24px] border border-border bg-card pb-4 shadow-[0_4px_16px_rgba(0,0,0,0.06)]" data-result-editor>
      <div className="flex items-center gap-3 rounded-t-[24px] bg-brand-soft px-5 py-[18px] text-brand-ink">
        <CoachFace emote="cheer" size={44} />
        <div className="min-w-0 flex-1">
          <label className="flex items-center gap-2">
            <input value={result.title} maxLength={80} onChange={(event) => onChange({ ...result, title: event.target.value })} placeholder={tr('coach.builder.result_title_hint', 'Name the card')}
              aria-label={tr('coach.builder.result_title', 'Card title')} className="min-w-0 flex-1 rounded-md bg-transparent text-[24px] font-bold leading-[30px] tracking-[-0.02em] outline-none placeholder:text-brand-ink/50 focus:bg-card/60 focus:ring-2 focus:ring-brand" />
            <PencilSimple size={16} weight="bold" aria-hidden="true" className="shrink-0" />
          </label>
          <p className="text-[13px] leading-[18px]">{tr('coach.builder.result_sample_who', 'A sample learner · today')}</p>
        </div>
      </div>
      <ol className="flex flex-col">
        {result.sections.map((section, index) => {
          const kind = kinds[section.answer]
          if (!kind) return null
          const isSelected = selected === section.id
          return <li key={section.id} className="px-2 pt-2" onDragOver={(event) => dragOver(event, index)} onDrop={(event) => drop(event, index)}>
            {over === index ? <div aria-hidden="true" className="mb-2 h-1 rounded-full bg-brand" /> : null}
            <div role="button" tabIndex={0} aria-pressed={isSelected} draggable onDragStart={(event) => { event.dataTransfer.setData(SECTION_DRAG, section.id); event.dataTransfer.effectAllowed = 'move' }}
              onClick={() => onSelect(section.id)} onKeyDown={(event) => keys(event, section.id)} data-section={section.id}
              className={`relative cursor-pointer rounded-[14px] px-4 py-3.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand ${isSelected ? 'border-[1.5px] border-brand bg-card' : 'border-[1.5px] border-transparent hover:bg-foreground/[0.03]'}`}>
              <ResultSectionView section={section} type={kind.type} card={kind.card} value={samples[section.answer]} quote={section.quote ? samples[section.quote] : undefined} />
              {isSelected ? <SectionMenu index={index} count={result.sections.length} onMove={(to) => setSections(moveSection(result.sections, index, to))} onRemove={() => { setSections(result.sections.filter((item) => item.id !== section.id)); onSelect(null) }} /> : null}
            </div>
          </li>
        })}
      </ol>
      <div className="px-2 pt-2" onDragOver={(event) => dragOver(event, result.sections.length)} onDragLeave={() => setOver(null)} onDrop={(event) => drop(event, result.sections.length)}>
        <div className={`flex flex-col items-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-brand bg-brand-soft px-4 py-[18px] text-center text-brand-ink ${over === result.sections.length ? 'ring-2 ring-brand' : ''}`} data-drop-zone>
          <p className="text-[15px] font-semibold">{tr('coach.builder.drop_here', 'Drop here to add a section')}</p>
          <p className="text-[13px]">{zoneHint}</p>
        </div>
      </div>
    </div>
  </div>
}

function SectionMenu({ index, count, onMove, onRemove }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void }) { // eslint-disable-line no-unused-vars
  return <span className="absolute right-2 top-2" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={tr('coach.builder.section_menu', 'More for this section')} className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"><DotsThree size={20} weight="bold" aria-hidden="true" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={index === 0} onSelect={() => onMove(index - 1)}>{tr('coach.builder.move_up', 'Move up')}</DropdownMenuItem>
        <DropdownMenuItem disabled={index === count - 1} onSelect={() => onMove(index + 2)}>{tr('coach.builder.move_down', 'Move down')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onRemove} className="text-destructive">{tr('coach.builder.remove_section', 'Remove section')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </span>
}

/**
 * A selected section's settings (CH-87): label, answer, look (looks that don't fit are off), a quote from another answer
 * in their own words, and Remove. The card as a whole has no settings for now.
 */
export function ResultSectionSidebar({ section, answers, onChange, onRemove }: { section: ResultSection | undefined; answers: ScriptAnswer[]; onChange: (section: ResultSection) => void; onRemove: () => void }) { // eslint-disable-line no-unused-vars
  if (!section) {
    return <div className="flex flex-col gap-2">
      <SidebarHeading>{tr('coach.builder.section', 'Section')}</SidebarHeading>
      <p className="text-[13px] leading-[18px] text-muted-foreground">{tr('coach.builder.section_pick', 'Select a section on the card to change it, or drag an answer onto the card to add one.')}</p>
    </div>
  }
  const answer = answers.find((row) => row.beat_id === section.answer)
  const quotes = answers.filter((row) => row.beat_id !== section.answer && QUOTABLE.includes(row.type))
  return <div className="flex flex-col gap-5">
    <SidebarHeading>{tr('coach.builder.section', 'Section')}</SidebarHeading>
    <TextField label={tr('coach.builder.section_label', 'Label')} value={section.label} maxLength={60} onChange={(label) => onChange({ ...section, label })} />
    <SelectField label={tr('coach.builder.section_answer', 'Answer')} value={section.answer} options={answers.map((row) => ({ value: row.beat_id, label: row.question }))}
      onChange={(id) => { const next = answers.find((row) => row.beat_id === id); if (next) onChange(withAnswer(section, next)) }} />
    {answer ? <div className="flex flex-col gap-1.5">
      <span className="text-[15px] font-semibold tracking-[-0.01em]">{tr('coach.activity.look', 'Look')}</span>
      <ResultLookPicker fits={LOOKS[answer.type]} value={section.look} onChange={(look) => onChange({ ...section, look })} />
    </div> : null}
    {quotes.length ? <SelectField label={tr('coach.builder.section_quote', 'Add a quote')} value={section.quote || ''}
      options={[{ value: '', label: tr('coach.builder.no_quote', 'No quote') }, ...quotes.map((row) => ({ value: row.beat_id, label: row.question }))]}
      onChange={(quote) => onChange({ ...section, quote: quote || null })} /> : null}
    <button type="button" onClick={onRemove} className="self-start rounded-md text-[13px] font-semibold text-muted-foreground hover:text-destructive focus-visible:outline-2 focus-visible:outline-brand">{tr('coach.builder.remove_section', 'Remove section')}</button>
  </div>
}
