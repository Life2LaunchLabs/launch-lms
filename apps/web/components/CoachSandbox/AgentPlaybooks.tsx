'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { BookOpen, MoreVertical, Trash2 } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Switch } from '@components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { FIELD_BOX, LabeledField } from '@components/Plans/builder-parts/BuilderControls'
import { errorMessage, useCoachPolicy } from '@components/Admin/Platform/Coach/CoachShell'
import type { CoachMatching, CoachPlaybook, CoachPlaybookWrite } from '@services/coach/admin'
import { cn } from '@/lib/utils'
import InThisSession from './SandboxUsage'
import { Loading, PanelHead, Pill, Problem, card, quiet } from './parts'

type Book = CoachPlaybook & { changed?: boolean }
const write = (book: Book): CoachPlaybookWrite => ({ title: book.title, used_when: book.used_when, body: book.body, always: book.always, enabled: book.enabled })
const SWITCH = 'data-[state=checked]:bg-[var(--org-primary-color,hsl(var(--brand)))]'
const VISIBLE = 6

function usePlaybooks() {
  const policy = useCoachPolicy()
  async function save(book: Book, patch: Partial<CoachPlaybookWrite>, done = '') {
    try {
      await policy.api.updatePlaybook(book.playbook_uuid, { ...write(book), ...patch }, policy.token)
      await policy.mutate()
      if (done) toast.success(done)
    } catch (reason) { toast.error(errorMessage(reason, 'Could not change the playbook.')) }
  }
  return { ...policy, save }
}

/** R4/Panel · Playbooks (DEV-381 E15, E19, F8): Matching, then one card per playbook with its On and Always menu. */
export function AgentPlaybooks({ onBack, onOpen }: { onBack: () => void; onOpen: React.Dispatch<string> }) {
  const { data, error, token, api, mutate, save } = usePlaybooks()
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const books = (data?.playbooks || []).filter((book) => !book.moment) as Book[]
  const always = books.filter((book) => book.always && book.enabled).length
  const off = books.filter((book) => !book.enabled).length

  async function create() {
    setBusy(true)
    try {
      const made = await api.createPlaybook({ title: 'New playbook', used_when: '', body: '', always: false, enabled: true }, token)
      await mutate()
      onOpen(made.playbook_uuid)
    } catch (reason) { toast.error(errorMessage(reason, 'Could not make a playbook.')); setBusy(false) }
  }

  return <div>
    <PanelHead title="Playbooks" onBack={onBack} sub={data ? `${books.length} playbooks · ${always} always on · ${off} off` : undefined}
      action={<Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" disabled={busy || !data} onClick={() => void create()}>New playbook</Button>} />
    {error ? <Problem>{errorMessage(error, 'Could not load the playbooks.')}</Problem> : !data ? <Loading>Loading…</Loading> : <div className="space-y-3">
      <Matching key={JSON.stringify(data.matching)} matching={data.matching} />
      <ul className="space-y-3" aria-label="Playbooks">
        {(all ? books : books.slice(0, VISIBLE)).map((book) => <li key={book.playbook_uuid} className={cn(card, 'relative p-4', !book.enabled && 'opacity-55')}>
          <button type="button" onClick={() => onOpen(book.playbook_uuid)} className="block w-full pr-10 text-left">
            <span className="flex items-center gap-2 text-[15px] font-bold text-foreground"><BookOpen aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="truncate">{book.title || 'Untitled'}</span></span>
            <span className="mt-1 line-clamp-2 text-[13px] leading-[18px] text-muted-foreground">{book.used_when || (book.always ? 'Any reply' : 'Add a Use when so Coach can match it.')}</span>
            {!book.enabled ? <Pill tone="off" className="mt-2">Off</Pill> : book.always ? <Pill tone="good" className="mt-2">Always</Pill> : null}
          </button>
          <div className="absolute right-2 top-3 flex items-center gap-1">
            {book.changed ? <span aria-label="Changed" className="h-2 w-2 rounded-full bg-[var(--org-primary-color,hsl(var(--brand)))]" /> : null}
            <PlaybookMenu book={book} onOpen={() => onOpen(book.playbook_uuid)} onSave={(patch) => void save(book, patch)} />
          </div>
        </li>)}
      </ul>
      {books.length > VISIBLE && !all ? <button type="button" className={cn(quiet, 'font-semibold hover:text-foreground')} onClick={() => setAll(true)}>{books.length - VISIBLE} more</button> : null}
    </div>}
  </div>
}

/** R4/Playbook menu (DEV-381 E19): On, Always on, Open playbook. */
function PlaybookMenu({ book, onOpen, onSave }: { book: Book; onOpen: () => void; onSave: React.Dispatch<Partial<CoachPlaybookWrite>> }) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><button type="button" aria-label={`${book.title} options`} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><MoreVertical className="h-4 w-4" /></button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5">
      <DropdownMenuItem onSelect={(event) => { event.preventDefault(); onSave({ enabled: !book.enabled }) }} className="justify-between py-2 text-[15px] font-semibold">On<Switch checked={book.enabled} tabIndex={-1} aria-hidden className={SWITCH} /></DropdownMenuItem>
      <DropdownMenuItem onSelect={(event) => { event.preventDefault(); onSave({ always: !book.always }) }} className="justify-between py-2 text-[15px] font-semibold">Always on<Switch checked={book.always} tabIndex={-1} aria-hidden className={SWITCH} /></DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onOpen} className="py-2 text-[15px] font-semibold">Open playbook</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}

/** The Matching card: its saved values show as values, not placeholders (DEV-381). */
function Matching({ matching }: { matching: CoachMatching }) {
  const { api, token, mutate } = useCoachPolicy()
  const [draft, setDraft] = useState({ min_similarity: String(matching.min_similarity), max_chars: String(matching.max_chars) })
  const similarity = Number(draft.min_similarity)
  const chars = Number(draft.max_chars.replace(/,/g, ''))
  const valid = draft.min_similarity !== '' && similarity >= 0 && similarity <= 1 && Number.isInteger(chars) && chars >= 500 && chars <= 60000
  async function save() {
    if (!valid) { toast.error('Similarity is 0 to 1; characters 500 to 60,000.'); setDraft({ min_similarity: String(matching.min_similarity), max_chars: String(matching.max_chars) }); return }
    if (similarity === matching.min_similarity && chars === matching.max_chars) return
    try { await mutate(await api.update({ matching: { min_similarity: similarity, max_chars: chars } }, token), { revalidate: false }) }
    catch (reason) { toast.error(errorMessage(reason, 'Could not save matching.')) }
  }
  const field = (label: string, key: 'min_similarity' | 'max_chars', mode: 'decimal' | 'numeric') => <label className="flex items-center justify-between gap-3">
    <span className="text-[13px] text-foreground">{label}</span>
    <input inputMode={mode} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} onBlur={() => void save()} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
      className="h-9 w-24 rounded-[10px] border border-border bg-muted px-3 text-right text-[13px] tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-[hsl(var(--brand))]" />
  </label>
  return <section aria-label="Matching" className={cn(card, 'space-y-3 p-4')}>
    <h3 className="text-[15px] font-bold text-foreground">Matching</h3>
    {field('Min similarity', 'min_similarity', 'decimal')}
    {field('Max characters', 'max_chars', 'numeric')}
    <p className={quiet}>Always-on playbooks go in first. Then the closest playbooks above the minimum, most similar first, until the character limit.</p>
  </section>
}

/** R4/Panel · Playbook (DEV-381 E16): rename by the title, On and Always, Undo and Save, delete; then Use when and Description. */
export function AgentPlaybook({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, api, token, mutate } = useCoachPolicy()
  const book = data?.playbooks.find((item) => item.playbook_uuid === id) as Book | undefined
  const [draft, setDraft] = useState<CoachPlaybookWrite | null>(book ? write(book) : null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (book && !draft) setDraft(write(book)) }, [book, draft])
  if (error) return <div><PanelHead title="Playbook" onBack={onBack} /><Problem>{errorMessage(error, 'Could not load the playbook.')}</Problem></div>
  if (!data || !draft) return <div><PanelHead title="Playbook" onBack={onBack} />{data && !book ? <Problem>This playbook is gone.</Problem> : <Loading>Loading…</Loading>}</div>
  const dirty = Boolean(book) && JSON.stringify(draft) !== JSON.stringify(write(book!))

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    try { await action(); await mutate(); if (done) toast.success(done) }
    catch (reason) { toast.error(errorMessage(reason, 'Could not change the playbook.')) }
    finally { setBusy(false) }
  }
  const save = () => run(() => api.updatePlaybook(id, { ...draft, title: draft.title.trim() || 'Untitled' }, token), '')
  const remove = () => run(async () => { await api.deletePlaybook(id, token); onBack() }, 'Playbook deleted.')

  return <div>
    <div className="mb-4 flex items-center gap-2">
      <PanelHead title="" onBack={onBack} />
      <input aria-label="Playbook title" value={draft.title} maxLength={200} onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        className="-mt-3 min-w-0 flex-1 rounded-[10px] border border-transparent bg-transparent px-2 py-1.5 text-lg font-extrabold tracking-[-0.02em] text-foreground hover:border-border focus-visible:border-border focus-visible:outline-none" />
    </div>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <label className="flex items-center gap-2 text-[15px] font-semibold text-foreground"><Switch checked={draft.enabled} onCheckedChange={(enabled) => setDraft({ ...draft, enabled })} className={SWITCH} />On</label>
      <label className="flex items-center gap-2 text-[15px] font-semibold text-foreground"><Switch checked={draft.always} onCheckedChange={(always) => setDraft({ ...draft, always })} className={SWITCH} />Always</label>
      <span className="ml-auto flex items-center gap-1">
        {dirty ? <Button type="button" variant="ghost" size="sm" className="h-9 px-3 text-[13px]" disabled={busy} onClick={() => setDraft(write(book!))}>Undo</Button> : null}
        <Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" disabled={busy || !dirty} onClick={() => void save()}>{dirty ? 'Save' : 'Saved'}</Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Delete playbook" disabled={busy} onClick={() => void remove()} className="h-9 w-9 text-muted-foreground"><Trash2 /></Button>
      </span>
    </div>
    <div className="mt-5 space-y-4">
      <LabeledField label="Use when" hint="Coach matches the learner’s message to this by meaning.">{(field) => <textarea id={field} rows={3} maxLength={2000} value={draft.used_when} onChange={(event) => setDraft({ ...draft, used_when: event.target.value })} className={cn(FIELD_BOX, 'resize-none bg-muted text-[15px] leading-6')} />}</LabeledField>
      <LabeledField label="Description">{(field) => <textarea id={field} rows={8} maxLength={60000} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} className={cn(FIELD_BOX, 'bg-muted text-[15px] leading-6')} />}</LabeledField>
    </div>
    <InThisSession section="playbooks" name={book?.title || ''} />
  </div>
}
