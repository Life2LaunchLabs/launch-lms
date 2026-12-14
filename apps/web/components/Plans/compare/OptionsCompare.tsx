'use client'

/* eslint-disable no-unused-vars -- parameter names in function types */
import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, ArrowsDownUp, PencilSimple, Plus } from '@phosphor-icons/react'
import { Button } from '@components/ui/button'
import { CompareTable, FitChip, sectionExplainer, sectionTitle, thresholdVars, type CompareCell, type CompareRow } from '@components/Plans/threshold-parts'
import { ordinal } from '@components/Plans/threshold/thresholdModel'
import useLifeNumbers from '@components/LifePlan/useLifeNumbers'
import { money, project, type Projection } from '@components/LifePlan/model'
import { routeDoc } from '@components/Goals/phases/dates'
import { leftAMonth, waysOf } from '@components/Goals/phases/compare'
import { byId } from '@components/Goals/phases/graph'
import { optionColor } from './BranchRow'
import { activityText } from '@components/Goals/phases/setup'
import { getUriWithOrg, routePaths } from '@services/config/config'
import type { LifeDoc, Phase } from '@services/life/life'
import { thresholdApi, thresholdKey, type Threshold } from '@services/life/thresholds'
import { changesByOption, gapLabel, gapsOf, NUDGES, nextFit, ranked, skillsLine, type GapKey } from './compareModel'
import { FillSheet, NoteSheet, ValuesSheet } from './CompareSheets'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

type Sheet = { kind: 'values' } | { kind: 'note'; option: string; prompt?: string } | { kind: 'fill'; option: string; gap: 'living' | 'getting_in' }

/**
 * PL-14 comparison at a fork (TR-21 to TR-23): the options after one phase side by side, with what changes in each,
 * money, getting in, how each fits the learner's values (they rate it), skills, what's still to fill in and their
 * notes. Ranking happens here (Rank); choosing finishes Valuing in the threshold. Full screen on a phone; beside the
 * map on a computer.
 */
export default function OptionsCompare({ doc, phaseId, options: unranked, orgslug, token, onBack, onRank, onLiving, className }: {
  doc: LifeDoc
  /** The phase the options come after: the threshold the comparison is kept in. */
  phaseId: string
  options: Phase[]
  orgslug: string
  token?: string
  onBack: () => void
  onRank: () => void
  /** TR-22: where the learner would live in an option, filled in from here and saved to the map. */
  onLiving: (optionId: string, living: string) => Promise<void>
  className?: string
}) {
  const { data: t, mutate } = useSWR<Threshold>(token ? thresholdKey(phaseId) : null, () => thresholdApi.get(phaseId, token), { revalidateOnFocus: false })
  const { valueOf } = useLifeNumbers(doc, token)
  const [sheet, setSheet] = React.useState<Sheet | null>(null)
  const [keepBackup, setKeepBackup] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const current = byId(doc, phaseId)
  const options = ranked(unranked)
  const ids = options.map((o) => o.id)
  const projs = React.useMemo(() => Object.fromEntries(ids.map((id) => [id, project(routeDoc(doc, id), valueOf)])) as Record<string, Projection>, [doc, valueOf, ids.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const ways = React.useMemo(() => Object.fromEntries(waysOf(doc, ids, (id) => projs[id]?.months ?? 0).map((w) => [w.id, w])), [doc, projs, ids.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn: () => Promise<Threshold>) => { const next = await fn(); await mutate(next, { revalidate: false }) }
  if (!current) return null

  const gettingIn = t?.getting_in || {}
  const values = t?.values || []
  const ratings = t?.ratings || {}
  const notes = t?.notes || {}
  const { shared, each } = changesByOption(current, options)
  const gaps = gapsOf(options, gettingIn)
  const phaseHref = (id: string) => getUriWithOrg(orgslug, routePaths.org.phase(id))
  const fill = (option: Phase, key: GapKey): CompareCell => ({
    gap: gapLabel(key),
    onFill: key === 'living' || key === 'getting_in' ? () => setSheet({ kind: 'fill', option: option.id, gap: key }) : () => { window.location.href = phaseHref(option.id) },
  })
  const has = (option: Phase, key: GapKey) => gaps[options.indexOf(option)].includes(key)
  const bullets = (items: string[]) => items.length ? <ul className="grid gap-1">{items.map((item) => <li key={item}>• {item}</li>)}</ul> : <span className="text-muted-foreground">{tr('plans.compare.no_other_change', 'Nothing else')}</span>

  // One cell per option, in ranking order; a gap is an object CompareTable turns into Fill in (TR-22).
  const cells = (cell: (o: Phase, i: number) => CompareCell) => options.map((o, i) => cell(o, i))
  const rows: CompareRow[] = [
    { key: 'changes', label: tr('plans.compare.what_changes', 'What changes'), cells: cells((o, i) => has(o, 'activities') ? fill(o, 'activities') : bullets(each[i])) },
    { key: 'money', label: tr('plans.compare.money', 'Money a month'), cells: cells((o) => {
      if (has(o, 'budget')) return fill(o, 'budget')
      const way = ways[o.id]
      if (!way || !o.lines?.length) return <span className="text-muted-foreground">{tr('plans.compare.no_budget', 'No budget yet')}</span>
      const left = Math.round(leftAMonth(way, projs[o.id]))
      return <span className={cn('font-semibold', left >= 0 ? 'text-good' : 'text-destructive')}>{tr('plans.compare.left_a_month', '{{amount}} left a month', { amount: money(left, { sign: true }) })}</span>
    }) },
    { key: 'getting_in', label: tr('plans.compare.getting_in', 'Getting in'), cells: cells((o) => has(o, 'getting_in') ? fill(o, 'getting_in')
      : <button type="button" onClick={() => setSheet({ kind: 'fill', option: o.id, gap: 'getting_in' })} className="text-left hover:underline focus-visible:outline-2 focus-visible:outline-brand">{gettingIn[o.id] || <span className="text-muted-foreground">{activityText(o.activities?.[0]) ? tr('plans.compare.add_getting_in', 'Add what it takes') : tr('plans.compare.nothing_to_apply', 'Nothing to apply for')}</span>}</button>) },
    { key: 'values', label: tr('plans.compare.values', 'Fits my values (you rate)'), cells: cells((o) => values.length
      ? <span className="grid gap-1.5">{values.map((value) => { const fit = ratings[o.id]?.[value]
        return <button key={value} type="button" disabled={!t} onClick={() => void act(() => thresholdApi.rate(phaseId, o.id, value, nextFit(fit), token))}
          aria-label={tr('plans.compare.rate', 'How {{option}} fits {{value}}: {{fit}}. Tap to change', { option: o.title, value, fit: fit ? fitWord(fit) : tr('plans.compare.not_rated', 'not rated') })}
          className="flex items-center justify-between gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-brand">
          <span className="min-w-0 truncate">{value}</span>{fit ? <FitChip fit={fit} /> : <span className="rounded-[14px] border border-dashed border-border px-2.5 py-[3px] text-xs font-semibold text-muted-foreground">{tr('plans.compare.rate_short', 'Rate')}</span>}
        </button> })}</span>
      : <button type="button" onClick={() => setSheet({ kind: 'values' })} className="text-left font-semibold text-brand-ink hover:underline">{tr('plans.compare.pick_values', 'Pick what matters to you')}</button>) },
    { key: 'skills', label: tr('plans.compare.skills', 'Skills and how I learn'), cells: cells((o) => { const line = skillsLine(t?.me?.pathway, o)
      return <span className={cn(line.tone === 'good' ? 'text-good' : line.tone === 'warn' ? 'text-[#b25a0c] dark:text-[#ffb070]' : 'text-muted-foreground')}>{line.text}</span> }) },
    { key: 'gaps', label: tr('plans.compare.still_to_fill', 'Still to fill in'), cells: cells((o, i) => gaps[i].length
      ? <span className="grid gap-1">{gaps[i].map((key) => <button key={key} type="button" onClick={(fill(o, key) as { onFill: () => void }).onFill} className="text-left font-semibold text-brand-ink hover:underline focus-visible:outline-2 focus-visible:outline-brand">{gapLabel(key)}</button>)}</span>
      : <span className="text-muted-foreground">{tr('plans.compare.all_filled', 'All filled in')}</span>) },
    { key: 'notes', label: tr('plans.compare.my_notes', 'My notes'), cells: cells((o) => <button type="button" onClick={() => setSheet({ kind: 'note', option: o.id })} className="text-left hover:underline focus-visible:outline-2 focus-visible:outline-brand">
      {notes[o.id] || <span className="text-muted-foreground">{tr('plans.compare.add_note', 'Add a note')}</span>}</button>) },
  ]

  const [first, second] = options
  const chosen = t?.choice ? options.find((o) => o.id === t.choice) : null
  const choose = async () => { if (!first) return; setBusy(true); try { await act(() => thresholdApi.choose(phaseId, first.id, keepBackup && second ? second.id : null, token)) } finally { setBusy(false) } }
  const noteOption = sheet?.kind === 'note' ? options.find((o) => o.id === sheet.option) : null
  const fillOption = sheet?.kind === 'fill' ? options.find((o) => o.id === sheet.option) : null
  const section = t?.section || 'valuing'
  const explain = sectionExplainer('valuing')

  return <div className={cn('flex min-w-0 flex-col gap-4', className)}>
    <button type="button" onClick={onBack} className="flex w-fit items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"><ArrowLeft size={16} aria-hidden="true" />{tr('plans.compare.back', 'Back to my map')}</button>
    <div>
      <h2 className="text-[26px] font-extrabold leading-tight tracking-tight">{tr('plans.compare.after', 'After {{phase}}', { phase: current.title.charAt(0).toLowerCase() + current.title.slice(1) })}</h2>
      <p className="text-sm text-muted-foreground">{tr('plans.compare.count', '{{count}} options · {{section}}', { count: options.length, section: sectionTitle(section) })}</p>
    </div>
    <div data-th="" style={thresholdVars('valuing')} className="grid gap-1 rounded-[18px] bg-[var(--th-tint)] px-4 py-3">
      <p className="font-bold text-[var(--th-ink)]">{sectionTitle('valuing')}</p>
      <p className="text-[15px] leading-snug text-foreground">{explain.meaning} {tr('plans.compare.how_to', 'Rate how each fits, add notes, then rank and choose.')}</p>
    </div>
    {shared.length ? <div className="grid gap-2"><p className="text-sm font-bold">{tr('plans.compare.every_option', 'Changing in every option')}</p>
      <ul className="flex flex-wrap gap-2">{shared.map((change) => <li key={change} className="rounded-2xl bg-muted px-3 py-1.5 text-[13px] font-semibold">{change}</li>)}</ul></div> : null}
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={onRank}><ArrowsDownUp size={16} aria-hidden="true" />{tr('plans.compare.rank', 'Rank')}</Button>
      <Button variant="outline" size="sm" onClick={() => setSheet({ kind: 'values' })}>{values.length ? <PencilSimple size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{values.length ? tr('plans.compare.edit_values', 'My values') : tr('plans.compare.add_values', 'Add my values')}</Button>
    </div>
    <CompareTable options={options.map((o, i) => ({ key: o.id, title: o.title, color: optionColor(i), rank: o.rank != null || options.length > 1 ? ordinal(i + 1) : null }))} rows={rows} />
    <div className="grid gap-2"><p className="text-sm font-bold">{tr('plans.compare.nudge', 'Need a nudge? Answer one in your notes')}</p>
      <ul className="flex flex-wrap gap-2">{NUDGES().map((prompt) => <li key={prompt}><button type="button" onClick={() => first && setSheet({ kind: 'note', option: first.id, prompt })}
        className="rounded-2xl bg-muted px-3 py-1.5 text-left text-[13px] font-semibold hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-brand">{prompt}</button></li>)}</ul></div>
    {first ? <section aria-label={tr('plans.compare.choose_label', 'Choose')} className="grid gap-3 rounded-[22px] bg-muted p-4">
      {chosen ? <>
        <p className="text-lg font-extrabold">{tr('plans.compare.you_chose', 'You chose {{option}}', { option: chosen.title })}</p>
        <p className="text-sm text-muted-foreground">{t?.backup ? tr('plans.compare.backup_is', 'Your backup is {{option}}.', { option: options.find((o) => o.id === t.backup)?.title || '' }) : tr('plans.compare.no_backup', 'No backup.')} {tr('plans.compare.change_any_time', 'Rank again and choose to change it.')}</p>
        <Link href={getUriWithOrg(orgslug, routePaths.org.phaseThreshold(phaseId, 'map'))} className="w-fit text-sm font-bold text-brand-ink hover:underline">{tr('plans.compare.open_threshold', 'Get ready in your threshold')}</Link>
      </> : null}
      {!chosen || chosen.id !== first.id ? <>
        <p className="text-lg font-extrabold">{tr('plans.compare.first_choice', 'Your first choice: {{option}}', { option: first.title })}</p>
        <p className="text-sm text-muted-foreground">{tr('plans.compare.not_forever', 'It’s a next step, not forever. You can change your mind and nothing you’ve done is lost.')}</p>
        {second ? <label className="flex items-center gap-2.5 text-sm font-semibold"><input type="checkbox" checked={keepBackup} onChange={(e) => setKeepBackup(e.target.checked)} className="size-5 accent-foreground" />
          {tr('plans.compare.keep_backup', 'Keep {{option}} as my backup', { option: second.title })}</label> : null}
        <Button onClick={() => void choose()} disabled={busy || !t} className="h-12 rounded-full">{tr('plans.compare.choose', 'Choose {{option}}', { option: first.title })}</Button>
      </> : null}
    </section> : null}

    <ValuesSheet open={sheet?.kind === 'values'} values={values} mine={t?.me?.values || []} onClose={() => setSheet(null)}
      onSave={async (next) => { await act(() => thresholdApi.setValues(phaseId, next, token)); setSheet(null) }} />
    <NoteSheet open={!!noteOption} option={noteOption?.title || ''} note={noteOption ? notes[noteOption.id] || '' : ''} prompt={sheet?.kind === 'note' ? sheet.prompt : null}
      choices={sheet?.kind === 'note' && sheet.prompt ? options.map((o) => ({ id: o.id, title: o.title, picked: o.id === sheet.option })) : undefined}
      onPick={(id) => setSheet((s) => (s?.kind === 'note' ? { ...s, option: id } : s))} onClose={() => setSheet(null)}
      onSave={async (text) => { if (!noteOption) return; await act(() => thresholdApi.note(phaseId, noteOption.id, text, token)); setSheet(null) }} />
    <FillSheet open={!!fillOption} kind={sheet?.kind === 'fill' ? sheet.gap : 'living'} option={fillOption?.title || ''} livingNow={current.living}
      isGap={!!fillOption && sheet?.kind === 'fill' && has(fillOption, sheet.gap)}
      current={fillOption ? (sheet?.kind === 'fill' && sheet.gap === 'living' ? fillOption.living || '' : gettingIn[fillOption.id] || '') : ''} onClose={() => setSheet(null)}
      onSave={async (value) => { if (!fillOption || sheet?.kind !== 'fill') return
        if (sheet.gap === 'living') await onLiving(fillOption.id, value)
        else await act(() => thresholdApi.gettingIn(phaseId, fillOption.id, value, token))
        setSheet(null) }} />
  </div>
}

const fitWord = (fit: 'fits' | 'partly' | 'not') => ({ fits: tr('plans.compare.fits', 'Fits'), partly: tr('plans.compare.partly', 'Partly'), not: tr('plans.compare.not', 'Doesn’t fit') }[fit])
