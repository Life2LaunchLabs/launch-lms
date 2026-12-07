'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { Briefcase, Check, Eye, FileText, Loader2, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Textarea } from '@components/ui/textarea'
import MediaPickerDialog from '@components/Objects/Media/MediaPickerDialog'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { goalsApi } from '@services/goals/goals'
import { normalizeMediaUrl } from '@services/media/media'
import type { Goal, Step, StepKindConfig, StepPortfolioDraft, StepSent } from '@services/goals/types'
import EditSheet from '../edit/EditSheet'
import { useGoalMutation } from '../useGoalActions'

import { tr } from '@/lib/tr'

type Kind = 'project' | 'experience'
type Media = StepPortfolioDraft['media'][number]

/** What a step goes into when it's done (PN-30), if anything. */
export const outcomeOf = (step: Pick<Step, 'type' | 'config'>): Kind | null => step.type === 'step' ? ((step.config as StepKindConfig).outcome?.kind || null) : null
export const sentOf = (step: Pick<Step, 'submission'>): StepSent | null => (step.submission?.sent as StepSent | undefined) || null

/** "In your portfolio · River trail": where a done step went (PN-34). */
export function sentLine(step: Pick<Step, 'submission'>): string | null {
  const sent = sentOf(step)
  return sent ? tr('goals.step_portfolio.in_your_portfolio', 'In your portfolio · {{title}}', { title: sent.title }) : null
}

export const sentHref = (sent: StepSent) => sent.kind === 'project' ? routePaths.org.portfolioProjectDetail(sent.item_uuid) : routePaths.org.portfolioTimelineDetail(sent.item_uuid)

const words = (kind: Kind) => kind === 'project'
  ? { add_new: tr('goals.step_portfolio.new_project', 'New project'), add_to: tr('goals.step_portfolio.add_to_a_project', 'Add to a project') }
  : { add_new: tr('goals.step_portfolio.new_experience', 'New experience'), add_to: tr('goals.step_portfolio.add_to_an_experience', 'Add to an experience') }

/** What adding to an existing one appends, under the step's title and date (PN-33). */
export function appendedNote(title: string, writeup: string, day: Date = new Date()): string {
  const when = day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return writeup.trim() ? `${title} · ${when}\n${writeup.trim()}` : ''
}

function Thumb({ item, onRemove }: { item: Media; onRemove?: () => void }) {
  return <span className="relative block h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-muted">
    {item.media_type === 'image' ? <img src={normalizeMediaUrl(item.url) || item.url} alt={item.name} className="h-full w-full object-cover" />
      : <span className="flex h-full w-full flex-col items-center justify-center gap-1 p-1.5 text-center text-[10px] font-bold text-muted-foreground"><FileText size={20} aria-hidden="true" /><span className="line-clamp-2">{item.name}</span></span>}
    {onRemove ? <button type="button" onClick={onRemove} aria-label={tr('goals.step_portfolio.remove_name', 'Remove {{name}}', { name: item.name })}
      className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/75 text-white hover:bg-black"><X size={13} strokeWidth={3} /></button> : null}
  </span>
}

/**
 * On a done step that names an outcome: where it went, or a way to put it in the portfolio now
 * (PN-36). ``asking`` opens the "Step done!" question right after the learner completes it (PN-31), or "Handed in"
 * when it waits on review (DEV-333).
 */
export function StepPortfolio({ goal, step, token, orgslug, viewerUserId, asking, onAsked }: {
  goal: Goal; step: Step; token?: string; orgslug: string; viewerUserId?: number; asking?: boolean; onAsked?: () => void
}) {
  const kind = outcomeOf(step)
  const sent = sentOf(step)
  const [view, setView] = React.useState<'ask' | 'new' | 'existing' | null>(null)
  // The sheets open outside the goal's coloured wrapper, so they take its colour with them.
  const anchor = React.useRef<HTMLSpanElement>(null)
  const [color, setColor] = React.useState('')
  const open = (next: 'ask' | 'new' | 'existing') => { setColor(anchor.current ? getComputedStyle(anchor.current).getPropertyValue('--plan-face').trim() : ''); setView(next) }
  React.useEffect(() => { if (asking && kind && !sent) open('ask') }, [asking]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!kind) return null
  const close = () => { setView(null); onAsked?.() }
  return <>
    <span ref={anchor} hidden />
    {sent ? <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
      <Briefcase size={15} aria-hidden="true" />{sentLine(step)}
      <Link href={getUriWithOrg(orgslug, sentHref(sent))} className="ml-1 text-[var(--plan-accent)] underline-offset-2 hover:underline">{tr('goals.step_portfolio.view', 'View')}</Link>
    </p> : <Button type="button" variant="surface" className="self-start" onClick={() => open('ask')}><Briefcase size={15} />{tr('goals.step_portfolio.put_it_in_your_portfolio', 'Put it in your portfolio')}</Button>}
    {view ? <PortfolioSheets goal={goal} step={step} kind={kind} view={view} color={color} setView={setView} token={token} orgslug={orgslug} viewerUserId={viewerUserId} onClose={close} /> : null}
  </>
}

/** Handed in and waiting on review: not done yet, so the question doesn't say it is (DEV-333). */
const waitsOnReview = (step: Step) => step.status === 'submitted' || step.state === 'waiting'

export function AskTitle({ step }: { step: Step }) {
  if (waitsOnReview(step)) return <span className="flex flex-col items-center gap-2 text-center">
    <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground"><Eye size={24} strokeWidth={2.5} aria-hidden="true" /></span>
    {tr('goals.step_portfolio.handed_in', 'Handed in')}</span>
  return <span className="flex flex-col items-center gap-2 text-center">
    <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-600 text-white shadow-[0_3px_0_theme(colors.emerald.800)]"><Check size={24} strokeWidth={3} aria-hidden="true" /></span>
    {tr('goals.step_portfolio.step_done', 'Step done!')}</span>
}

/** The question under the title: who reviews a handed-in step, then whether it goes in the portfolio. */
export function askLine(step: Step) {
  if (!waitsOnReview(step)) return tr('goals.step_portfolio.put_it_in', 'Put it in your portfolio?')
  return step.reviewer?.name ? tr('goals.step_portfolio.reviewer_will_review', '{{name}} will review it. Put it in your portfolio?', { name: step.reviewer.name })
    : tr('goals.step_portfolio.waiting_review_put_it_in', 'It’s waiting for review. Put it in your portfolio?')
}

function PortfolioSheets({ goal, step, kind, view, color, setView, token, orgslug, viewerUserId, onClose }: {
  goal: Goal; step: Step; kind: Kind; view: 'ask' | 'new' | 'existing'; color: string; setView: (view: 'ask' | 'new' | 'existing' | null) => void // eslint-disable-line no-unused-vars
  token?: string; orgslug: string; viewerUserId?: number; onClose: () => void
}) {
  const { data: draft } = useSWR(['step-portfolio', goal.goal_uuid, step.step_uuid], () => goalsApi.stepPortfolio(goal.goal_uuid, step.step_uuid, token))
  const [media, setMedia] = React.useState<Media[] | null>(null)
  const [title, setTitle] = React.useState<string | null>(null)
  const [writeup, setWriteup] = React.useState<string | null>(null)
  const [target, setTarget] = React.useState<string | null>(null)
  const [picking, setPicking] = React.useState(false)
  const { busy, run } = useGoalMutation(goal.goal_uuid)
  const label = words(kind)
  const shownMedia = media ?? draft?.media ?? []
  const shownTitle = title ?? draft?.title ?? step.title
  const shownWriteup = writeup ?? draft?.writeup ?? ''
  const picked = target ?? draft?.existing[0]?.uuid ?? null

  const save = async () => {
    if (!draft) return
    const existing = view === 'existing'
    try {
      await run(async () => {
        const result = await goalsApi.sendToPortfolio(goal.goal_uuid, step.step_uuid, {
          target: existing ? 'existing' : 'new', item_uuid: existing ? picked : null, title: shownTitle, writeup: shownWriteup, asset_uuids: shownMedia.map((item) => item.asset_uuid),
        }, token)
        // Back on the goal where they were, with a way to see it (PN-34).
        toast.success(() => <span className="flex items-center gap-3">{tr('goals.step_portfolio.added', 'Added to your portfolio')}
          <Link href={getUriWithOrg(orgslug, sentHref(result.sent))} className="font-bold underline">{tr('goals.step_portfolio.view', 'View')}</Link></span>)
        return result.goal
      })
      onClose()
    } catch { /* toast shown */ }
  }

  if (view === 'ask') return <EditSheet open onOpenChange={(open) => { if (!open) onClose() }} color={color} title={<AskTitle step={step} />} description={<span className="block text-center">{askLine(step)}</span>}>
    <div className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-3">
      {shownMedia.length ? <div className="flex gap-2 overflow-x-auto">{shownMedia.slice(0, 4).map((item) => <Thumb key={item.asset_uuid} item={item} />)}</div> : null}
      <p className="font-bold">{step.title}</p>
      {shownWriteup ? <p className="line-clamp-2 text-sm text-muted-foreground">{shownWriteup}</p> : null}
    </div>
    <p className="text-center text-xs text-muted-foreground">{tr('goals.step_portfolio.comes_along', 'Title, story and photos come along. You can change anything.')}</p>
    <div className="flex flex-col gap-2">
      <Button type="button" variant="plan" disabled={!draft} onClick={() => setView('new')}><Plus size={15} />{label.add_new}</Button>
      <Button type="button" variant="surface" disabled={!draft || !draft.existing.length} onClick={() => setView('existing')}><Briefcase size={15} />{label.add_to}</Button>
      <Button type="button" variant="ghost" onClick={onClose}>{tr('goals.step_portfolio.not_now', 'Not now')}</Button>
    </div>
  </EditSheet>

  const tabs = <div role="tablist" aria-label={tr('goals.step_portfolio.where_it_goes', 'Where it goes')} className="grid grid-cols-2 rounded-full bg-muted p-1">
    {(['new', 'existing'] as const).map((tab) => <button key={tab} type="button" role="tab" aria-selected={view === tab} disabled={tab === 'existing' && !draft?.existing.length} onClick={() => setView(tab)}
      className={cn('min-h-9 rounded-full px-3 text-sm font-bold transition disabled:opacity-50', view === tab ? 'bg-card shadow-sm' : 'text-muted-foreground')}>{tab === 'new' ? label.add_new : label.add_to}</button>)}
  </div>
  return <EditSheet open onOpenChange={(open) => { if (!open) onClose() }} color={color} title={tabs}
    footer={<><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{tr('goals.goal_stages.cancel', 'Cancel')}</Button>
      <Button type="button" variant="plan" disabled={busy || !draft || (view === 'existing' && !picked) || (view === 'new' && !shownTitle.trim())} onClick={() => void save()}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : null}{view === 'new' ? tr('goals.goal_stages.save', 'Save') : tr('goals.step_portfolio.add', 'Add')}</Button></>}>
    {!draft ? <Loader2 className="mx-auto animate-spin text-muted-foreground" /> : view === 'new' ? <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2" aria-labelledby="portfolio-media">
        <h3 id="portfolio-media" className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.step_portfolio.media', 'Media')}</h3>
        <div className="flex flex-wrap gap-2">
          {shownMedia.map((item) => <Thumb key={item.asset_uuid} item={item} onRemove={() => setMedia(shownMedia.filter((other) => other.asset_uuid !== item.asset_uuid))} />)}
          <button type="button" onClick={() => setPicking(true)} className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-xs font-bold text-[var(--plan-accent)] hover:border-[var(--plan-face)]"><Plus size={18} />{tr('goals.step_portfolio.add', 'Add')}</button>
        </div>
        <p className="text-xs text-muted-foreground">{tr('goals.step_portfolio.add_more', 'Add more from My uploads, including your other steps.')}</p>
      </section>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.step_portfolio.title', 'Title')}</span>
        <Input value={shownTitle} maxLength={300} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="flex flex-col gap-1.5"><span className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.step_portfolio.write_up', 'Write-up')}</span>
        <Textarea value={shownWriteup} rows={5} onChange={(event) => setWriteup(event.target.value)} /></label>
      <p className="text-center text-xs text-muted-foreground">{tr('goals.step_portfolio.saving_brings_you_back', 'Saving puts it in your portfolio and brings you back here. Your portfolio’s sharing settings decide who sees it.')}</p>
    </div> : <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={tr('goals.step_portfolio.add_to', 'Add to')} className="flex flex-col gap-2">
        {draft.existing.map((item) => <button key={item.uuid} type="button" role="radio" aria-checked={picked === item.uuid} onClick={() => setTarget(item.uuid)}
          className={cn('flex min-h-14 items-center gap-3 rounded-2xl border-2 bg-background px-3 text-left transition', picked === item.uuid ? 'border-[var(--plan-face)]' : 'border-border hover:border-[var(--plan-face)]')}>
          <Briefcase size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate font-bold">{item.title}</span>
          <span aria-hidden="true" className={cn('h-5 w-5 shrink-0 rounded-full border-2', picked === item.uuid ? 'border-[6px] border-[var(--plan-face)]' : 'border-border')} />
        </button>)}
      </div>
      <section className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-3" aria-labelledby="portfolio-added">
        <h3 id="portfolio-added" className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.step_portfolio.what_gets_added', 'What gets added')}</h3>
        {shownMedia.length ? <div className="flex items-center gap-2"><Thumb item={shownMedia[0]} /><span className="text-sm font-bold">{tr('goals.step_portfolio.plus_media', '+{{count}} to media', { count: shownMedia.length })}</span></div> : null}
        {appendedNote(step.title, shownWriteup) ? <p className="whitespace-pre-wrap rounded-xl border border-[var(--plan-face)] bg-card p-3 text-sm">{appendedNote(step.title, shownWriteup)}</p> : null}
        <p className="text-xs text-muted-foreground">{tr('goals.step_portfolio.stays', 'The title and the earlier write-up stay as they are.')}</p>
      </section>
    </div>}
    {viewerUserId ? <MediaPickerDialog open={picking} onOpenChange={setPicking} title={tr('goals.step_portfolio.add_media', 'Add from your uploads')} owner={{ type: 'user', id: viewerUserId }} mediaType="image" accessToken={token}
      onSave={(asset) => { setMedia([...shownMedia.filter((item) => item.asset_uuid !== asset.asset_uuid), { asset_uuid: asset.asset_uuid, name: asset.title || asset.filename || '', url: asset.url, media_type: 'image' }]); setPicking(false) }} /> : null}
  </EditSheet>
}
