'use client'

import { DotsThree, Image as ImageIcon, Plus, UploadSimple, X } from '@phosphor-icons/react'
import { CoachFace } from '@components/Hub/library'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import type { MomentBeat, ScriptBeat, TeachBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import CardEditor from './CardEditor'
import { beatProblem } from './script'

const lineBox = 'w-full resize-none rounded-[20px] border-2 border-border bg-card px-[18px] py-[14px] text-[18px] font-bold leading-6 tracking-[-0.02em] text-foreground outline-none [field-sizing:content] focus:border-brand placeholder:font-semibold placeholder:text-muted-foreground'
const addLine = 'inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand'

export type BeatActions = { up?: () => void; down?: () => void; copy: () => void; remove: () => void }

/** What Coach says, line by line, exactly as written (CH-76). */
function Lines({ lines, onChange, after = false, face = false }: { lines: string[]; onChange: (next: string[]) => void; after?: boolean; face?: boolean }) { // eslint-disable-line no-unused-vars
  return <div className="flex flex-col gap-2">
    {lines.map((line, index) => <div key={index} className="flex items-start gap-3">
      {face && index === 0 ? <CoachFace emote="talk" size={40} /> : <span aria-hidden="true" className="w-10 shrink-0" />}
      <div className="relative min-w-0 flex-1">
        <textarea value={line} rows={1} maxLength={600} onChange={(event) => onChange(lines.map((item, at) => at === index ? event.target.value : item))}
          aria-label={after ? tr('coach.builder.line_after_n', 'Coach says after the card, line {{n}}', { n: index + 1 }) : tr('coach.builder.line_n', 'Coach says, line {{n}}', { n: index + 1 })}
          placeholder={tr('coach.builder.line_placeholder', 'What Coach says')} className={lineBox} />
        {lines.length > 1 || after ? <button type="button" onClick={() => onChange(lines.filter((_, at) => at !== index))} aria-label={tr('coach.builder.remove_line', 'Remove this line')}
          className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"><X size={11} weight="bold" aria-hidden="true" /></button> : null}
      </div>
    </div>)}
    {lines.length < 6 ? <p className="flex items-center gap-1.5 pl-[52px] text-[13px] text-muted-foreground">
      <button type="button" onClick={() => onChange([...lines, ''])} className={addLine}><Plus size={14} weight="bold" aria-hidden="true" />{after ? tr('coach.builder.add_line_after', 'Add a line after the card') : tr('coach.builder.add_line', 'Add a line')}</button>
      {!after ? <span>· {tr('coach.builder.says_exactly', 'Coach says these exactly')}</span> : null}
    </p> : null}
  </div>
}

function Media({ beat, onChange, onPick }: { beat: TeachBeat; onChange: (beat: TeachBeat) => void; onPick: () => void }) { // eslint-disable-line no-unused-vars
  const media = beat.media
  if (!media) {
    return <button type="button" onClick={onPick} className="ml-[52px] flex h-24 items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-border text-[15px] font-semibold text-brand hover:border-brand focus-visible:outline-2 focus-visible:outline-brand">
      <ImageIcon size={18} aria-hidden="true" />{tr('coach.builder.add_media', 'Add a picture or video (optional)')}
    </button>
  }
  return <div className="ml-[52px] rounded-[18px] border-2 border-brand bg-card p-2.5">
    <div className="relative grid aspect-[16/7] place-items-center overflow-hidden rounded-xl bg-brand-soft">
      {media.kind === 'picture' ? <img src={media.url} alt={media.alt || ''} className="size-full object-cover" /> : <video src={media.url} className="size-full object-cover" controls preload="metadata" />}
    </div>
    <div className="mt-2 flex items-center justify-center gap-4 text-[13px] font-semibold">
      <button type="button" onClick={onPick} className="inline-flex items-center gap-1.5 text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"><UploadSimple size={14} aria-hidden="true" />{tr('coach.builder.replace_media', 'Replace picture or video')}</button>
      <button type="button" onClick={() => onChange({ ...beat, media: null })} className="text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-brand">{tr('coach.builder.remove_media', 'Remove')}</button>
    </div>
  </div>
}

/** A moment as learners see it (CH-72): full screen, Coach's face, a title, Coach's words and one button. */
export function MomentScreen({ beat, onButton, eyebrow, className = '' }: { beat: MomentBeat; onButton?: () => void; eyebrow?: string; className?: string }) {
  const coach = beat.style === 'coach'
  return <div data-moment={beat.style} className={`relative flex flex-col items-center justify-center gap-4 px-8 text-center ${coach ? 'bg-brand text-white' : 'bg-background text-foreground'} ${className}`}>
    {eyebrow ? <p className={`absolute inset-x-6 top-6 truncate text-[12px] font-extrabold uppercase tracking-[0.08em] ${coach ? 'text-white/80' : 'text-muted-foreground'}`} data-activity-eyebrow>{eyebrow}</p> : null}
    {/* On the brand color, Coach sits on a light disc so its face stays visible. */}
    <span className={coach ? 'rounded-full bg-white/95 p-3' : ''}><CoachFace emote={beat.face} size={coach ? 104 : 120} tone={coach ? 'dark' : undefined} /></span>
    <h2 className="text-[22px] font-extrabold leading-7 tracking-[-0.02em] [word-break:break-word]">{beat.heading || tr('coach.builder.moment_title_hint', 'Title')}</h2>
    {beat.says ? <p className={`max-w-[34ch] text-[15px] leading-[22px] [word-break:break-word] ${coach ? 'text-white/90' : 'text-muted-foreground'}`}>{beat.says}</p> : null}
    <button type="button" onClick={onButton} className={`h-12 rounded-[14px] border-2 border-b-[5px] px-6 text-[13px] font-extrabold uppercase tracking-[0.08em] focus-visible:outline-2 focus-visible:outline-offset-2 ${coach ? 'border-white/80 bg-white text-[#10191e] focus-visible:outline-white' : 'border-brand bg-brand text-white focus-visible:outline-brand'}`}>
      {beat.button || tr('coach.builder.moment_button_hint', 'Button')}
    </button>
  </div>
}

/** The selected beat in the middle of the builder: written in place, as learners will get it. */
export default function BeatCanvas({ beat, onChange, actions, onPickMedia }: { beat: ScriptBeat; onChange: (beat: ScriptBeat) => void; actions: BeatActions; onPickMedia: () => void }) { // eslint-disable-line no-unused-vars
  const problem = beatProblem(beat)
  const kindLabel = { moment: tr('coach.builder.kind_moment', 'Moment'), teach: tr('coach.builder.kind_teach', 'Teach'), ask: tr('coach.builder.kind_ask', 'Ask') }[beat.kind]
  const head = <div className="mb-4 flex items-center gap-2.5">
    <span className="shrink-0 rounded-lg bg-brand-soft px-2.5 py-1 text-[13px] font-semibold text-brand-ink">{kindLabel}</span>
    <input value={beat.title} maxLength={120} onChange={(event) => onChange({ ...beat, title: event.target.value })} aria-label={tr('coach.builder.beat_name', 'Beat name (only you see it)')}
      placeholder={tr('coach.builder.beat_name_placeholder', 'Name this beat')} className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-0.5 text-[18px] font-bold tracking-[-0.02em] outline-none hover:bg-foreground/[0.04] focus:bg-card focus:ring-2 focus:ring-brand" />
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={tr('coach.builder.beat_menu', 'More for this beat')} className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"><DotsThree size={22} weight="bold" aria-hidden="true" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={!actions.up} onSelect={() => actions.up?.()}>{tr('coach.builder.move_up', 'Move up')}</DropdownMenuItem>
        <DropdownMenuItem disabled={!actions.down} onSelect={() => actions.down?.()}>{tr('coach.builder.move_down', 'Move down')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={actions.copy}>{tr('coach.builder.copy', 'Copy')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={actions.remove} className="text-destructive">{tr('coach.builder.remove', 'Remove')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
  const note = problem ? <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" role="status">{problem}</p> : null

  if (beat.kind === 'moment') {
    return <div className="mx-auto w-full max-w-[560px]">{head}{note}
      <MomentScreen beat={beat} className="mx-auto aspect-[9/16] w-full max-w-[343px] rounded-[4px] shadow-[0_8px_24px_rgba(0,0,0,0.12)]" />
    </div>
  }
  return <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
    <div>{head}{note}</div>
    <Lines lines={beat.lines.length ? beat.lines : ['']} onChange={(lines) => onChange({ ...beat, lines })} face />
    {beat.kind === 'teach' ? <Media beat={beat} onChange={onChange} onPick={onPickMedia} />
      : <div className="ml-[52px]"><CardEditor card={beat.card} onChange={(card) => onChange({ ...beat, card })} /></div>}
    <Lines lines={beat.lines_after} onChange={(lines_after) => onChange({ ...beat, lines_after })} after />
  </div>
}
