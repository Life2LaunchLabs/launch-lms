'use client'

import { ArrowLeft } from '@phosphor-icons/react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useOrg } from '@components/Contexts/OrgContext'
import OrgMediaPicker from '@components/Objects/Media/OrgMediaPicker'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { saveCoachActivityScript, type CoachActivityDraft, type CoachScript, type ScriptBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import BeatCanvas from './BeatCanvas'
import BeatSidebar from './BeatSidebar'
import { CoachBrief, CoachStyleSidebar } from './CoachTab'
import PreviewOverlay from './PreviewOverlay'
import { ResultAnswers, ResultCardEditor, ResultSectionSidebar } from './ResultTab'
import ScriptRail from './ScriptRail'
import { answersOf, copyBeat, forSave, insertBeat, moveBeat, newBeat, newSection, removeBeat, resultForSave } from './script'

type Tab = 'script' | 'result' | 'coach'
type SaveState = 'saved' | 'saving' | 'unsaved' | 'failed'

const pushButton = 'h-10 rounded-[12px] border-2 border-b-4 px-4 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50'

/** Saves a while after the last change, and at once when asked (before Publish or leaving). */
function useAutosave(orgId: number, activityUuid: string, token: string | undefined, script: CoachScript, title: string) {
  const current = JSON.stringify({ script, title })
  const [saved, setSaved] = useState(current)
  const [phase, setPhase] = useState<'idle' | 'saving' | 'failed'>('idle')
  const [error, setError] = useState('')
  const latest = useRef({ script, title, current })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { latest.current = { script, title, current } }, [script, title, current])
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!token) return false
    const { script: now, title: name, current: snapshot } = latest.current
    setPhase('saving')
    try {
      await saveCoachActivityScript(orgId, activityUuid, { script: forSave(now), title: name }, token)
      setSaved(snapshot); setPhase('idle'); setError('')
      return true
    } catch (caught: any) {
      setPhase('failed'); setError(typeof caught?.message === 'string' ? caught.message : '')
      return false
    }
  }, [orgId, activityUuid, token])
  const dirty = current !== saved
  useEffect(() => {
    if (!dirty) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 900)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [current, dirty, flush])
  const state: SaveState = phase === 'saving' ? 'saving' : phase === 'failed' && dirty ? 'failed' : dirty ? 'unsaved' : 'saved'
  return { state, error, flush }
}

/**
 * The coach activity builder (CO-6): Script, Result and Coach tabs, Preview beside Publish. The script lists every
 * beat (CH-70); the middle shows the selected beat as learners get it; its settings are in the sidebar.
 */
export default function CoachActivityBuilder({ initial }: { initial: CoachActivityDraft }) {
  const router = useRouter()
  const org = useOrg() as { slug?: string } | null
  const session = useLHSession() as { data?: { tokens?: { access_token?: string } } }
  const token = session?.data?.tokens?.access_token
  const orgId = Number(initial.template.org_id)
  const [title, setTitle] = useState(initial.title)
  const [script, setScript] = useState<CoachScript>(() => { const result = resultForSave(initial.script); return { ...initial.script, result: { ...result, title: result.title || initial.title } } })
  const [selected, setSelected] = useState(0)
  const [section, setSection] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('script')
  const [previewing, setPreviewing] = useState(false)
  const [picking, setPicking] = useState<'picture' | 'video' | null>(null)
  const save = useAutosave(orgId, initial.activity_uuid, token, script, title)
  const beats = script.beats
  const beat: ScriptBeat | undefined = beats[Math.min(selected, beats.length - 1)]
  const at = Math.min(selected, beats.length - 1)
  const answers = useMemo(() => answersOf(script), [script])
  const planHref = org?.slug ? getUriWithOrg(org.slug, routePaths.org.admin.template(initial.template.template_uuid)) : ''

  const setBeats = (next: ScriptBeat[], select?: number) => { setScript((now) => ({ ...now, beats: next })); if (select !== undefined) setSelected(Math.max(0, select)) }
  const changeBeat = (next: ScriptBeat) => setBeats(beats.map((item, index) => index === at ? next : item))
  const add = (kind: ScriptBeat['kind']) => { const made = insertBeat(beats, newBeat(kind), tab === 'script' ? at : beats.length - 1); setBeats(made.beats, made.at); setTab('script') }
  const result = script.result
  const setResult = (next: CoachScript['result']) => setScript((now) => ({ ...now, result: next }))
  const onCard = useMemo(() => new Set(result.sections.map((item) => item.answer)), [result])
  const addSection = (answer: (typeof answers)[number]) => { const made = newSection(answer); setResult({ ...result, sections: [...result.sections, made] }); setSection(made.id) }
  const leave = async (href: string) => { if (save.state !== 'saved') await save.flush(); if (href) router.push(href) }
  const publish = async () => { if (await save.flush() && planHref) router.push(`${planHref}?publish=1`) }

  const saveLabel = { saved: tr('coach.builder.saved', 'Draft, saved'), saving: tr('coach.builder.saving', 'Draft, saving…'), unsaved: tr('coach.builder.unsaved', 'Draft, not saved yet'), failed: tr('coach.builder.save_failed', 'Couldn’t save. Check the highlighted beat and try again.') }[save.state]
  const tabs: { key: Tab; label: string }[] = [{ key: 'script', label: tr('coach.builder.tab_script', 'Script') }, { key: 'result', label: tr('coach.builder.tab_result', 'Result') }, { key: 'coach', label: tr('coach.builder.tab_coach', 'Coach') }]

  const middle = tab === 'coach' ? <CoachBrief coach={script.coach} onChange={(coach) => setScript((now) => ({ ...now, coach }))} />
    : tab === 'result' ? <ResultCardEditor script={script} answers={answers} selected={section} onSelect={setSection} onChange={setResult} />
    : beat ? <BeatCanvas beat={beat} onChange={changeBeat} onPickMedia={() => setPicking('picture')} actions={{
      up: at > 0 ? () => setBeats(moveBeat(beats, at, at - 1), at - 1) : undefined,
      down: at < beats.length - 1 ? () => setBeats(moveBeat(beats, at, at + 1), at + 1) : undefined,
      copy: () => setBeats(copyBeat(beats, at), at + 1),
      remove: () => setBeats(removeBeat(beats, at), Math.min(at, beats.length - 2)),
    }} />
    : <p className="mx-auto max-w-[420px] pt-10 text-center text-[15px] text-muted-foreground">{tr('coach.builder.empty', 'The script is empty. Add a beat to start.')}</p>
  const side = tab === 'coach' ? <CoachStyleSidebar coach={script.coach} onChange={(coach) => setScript((now) => ({ ...now, coach }))} />
    : tab === 'result' ? <ResultSectionSidebar section={result.sections.find((item) => item.id === section)} answers={answers}
      onChange={(next) => setResult({ ...result, sections: result.sections.map((item) => item.id === next.id ? next : item) })}
      onRemove={() => { setResult({ ...result, sections: result.sections.filter((item) => item.id !== section) }); setSection(null) }} />
    : beat ? <BeatSidebar beat={beat} onChange={changeBeat} onPickMedia={setPicking} /> : null

  return <div className="flex min-h-dvh w-full min-w-0 flex-col bg-background text-foreground lg:h-dvh" data-coach-builder>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2.5 lg:flex-nowrap lg:px-5">
        <button type="button" onClick={() => void leave(planHref)} aria-label={tr('coach.builder.back', 'Back to the plan')} className="grid size-9 place-items-center rounded-full hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><ArrowLeft size={20} weight="bold" aria-hidden="true" /></button>
        <div className="min-w-0 flex-1 lg:flex-none lg:basis-[320px]">
          <input value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} aria-label={tr('coach.builder.activity_name', 'Activity name')}
            className="w-full rounded-md bg-transparent px-1 text-[18px] font-bold tracking-[-0.02em] outline-none hover:bg-foreground/[0.04] focus:bg-card focus:ring-2 focus:ring-brand" />
          <p className={`truncate px-1 text-[13px] ${save.state === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`} role="status" title={save.error || undefined}>
            {tr('coach.builder.coach_activity', 'Coach activity')} · {saveLabel}
          </p>
        </div>
        <div role="tablist" aria-label={tr('coach.builder.tabs', 'Builder')} className="order-2 flex w-full rounded-xl border border-border bg-foreground/[0.04] p-1 lg:order-none lg:mx-auto lg:w-auto">
          {tabs.map((item) => <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => setTab(item.key)}
            className={`h-9 flex-1 rounded-[9px] px-4 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand lg:flex-none ${tab === item.key ? 'bg-background font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{item.label}</button>)}
        </div>
        <div className="order-3 flex w-full items-center gap-2 lg:order-none lg:w-auto [&>button]:flex-1 lg:[&>button]:flex-none">
          <button type="button" onClick={() => setPreviewing(true)} className={`${pushButton} border-border bg-card text-foreground hover:bg-foreground/[0.04]`}>{tr('coach.builder.preview', 'Preview')}</button>
          <button type="button" onClick={() => void publish()} disabled={save.state === 'saving' || !planHref} className={`${pushButton} border-brand border-b-[color:color-mix(in_srgb,hsl(var(--brand))_70%,black)] bg-brand text-white hover:brightness-105`}>{tr('coach.builder.publish', 'Publish')}</button>
        </div>
      </header>
      {save.state === 'failed' && save.error ? <p role="alert" className="border-b border-border bg-destructive/10 px-5 py-2 text-[13px] text-destructive">{save.error}</p> : null}
      <div className="grid min-h-0 flex-1 lg:grid-cols-[280px_minmax(0,1fr)_300px]">
        <aside className="border-b border-border p-3 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-3 lg:pt-5">
          {tab === 'result' ? <ResultAnswers answers={answers} onCard={onCard} onAdd={addSection} />
            : <ScriptRail beats={beats} selected={tab === 'script' ? at : -1} onSelect={(index) => { setSelected(index); setTab('script') }}
              onMove={(from, to) => setBeats(moveBeat(beats, from, to), to)} onAdd={add} />}
        </aside>
        <main className="min-w-0 bg-foreground/[0.03] px-4 py-6 lg:overflow-y-auto lg:px-8 lg:py-10" aria-label={tabs.find((item) => item.key === tab)?.label}>{middle}</main>
        <aside className="border-t border-border p-5 lg:overflow-y-auto lg:border-l lg:border-t-0" aria-label={tr('coach.builder.settings', 'Settings')}>{side}</aside>
      </div>
      {previewing ? <PreviewOverlay open onOpenChange={setPreviewing} script={forSave(script)} title={title} /> : null}
      {picking ? <OrgMediaPicker open onOpenChange={(open) => { if (!open) setPicking(null) }} orgId={orgId} accessToken={token} mediaType={picking === 'video' ? 'video' : 'image'}
        title={picking === 'video' ? tr('coach.builder.pick_video', 'Add a video') : tr('coach.builder.pick_picture', 'Add a picture')}
        onSave={(asset) => { if (beat?.kind === 'teach') changeBeat({ ...beat, media: { kind: picking, url: asset.url, alt: beat.media?.alt || '' } }) }} /> : null}
  </div>
}
