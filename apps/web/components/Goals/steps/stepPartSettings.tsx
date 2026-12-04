'use client'

import React from 'react'
import MaterialsEditor from '@components/Goals/edit/MaterialsEditor'
import type { StepLookAt, StepMaterial, StepPart } from '@services/goals/types'
import { cn } from '@/lib/utils'

import { tr } from '@/lib/tr'

type Accept = NonNullable<StepPart['accepts']>[number]

/** What a file part can take (PB-05): documents, images, video, links, or a mix. */
export const ACCEPTS = (): Array<[Accept, string]> => [
  ['document', tr('goals.step_parts.documents', 'Documents')], ['image', tr('goals.step_parts.images', 'Images')],
  ['video', tr('goals.step_parts.video', 'Video')], ['link', tr('goals.step_parts.links', 'Links')],
]

const field = 'h-7 w-14 rounded-lg border-2 border-border bg-background px-1.5 text-center text-xs font-bold'

/** Turns a typed number into a whole number from 1, or nothing when it's empty. */
export const wholeNumber = (text: string) => text.trim() ? Math.max(1, Math.round(Number(text)) || 1) : null

/**
 * A part's own settings, under its row: a file or photo part takes one or at least a number (PB-04), a file part says
 * what it takes (PB-05), and a written answer can have a word limit (PB-06).
 */
// eslint-disable-next-line no-unused-vars
export function PartSettings({ part, onChange }: { part: StepPart; onChange: (part: StepPart) => void }) {
  if (part.kind === 'file' || part.kind === 'photo') {
    const accepts: Accept[] = part.accepts?.length ? part.accepts : ['document', 'image']
    const toggle = (kind: Accept) => {
      const next = accepts.includes(kind) ? accepts.filter((item) => item !== kind) : [...accepts, kind]
      if (next.length) onChange({ ...part, accepts: next })
    }
    return <div className="order-last flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-bold text-muted-foreground">
      <label className="flex items-center gap-1.5">{tr('goals.step_parts.at_least', 'At least')}
        <input type="number" min={1} value={part.min || 1} onChange={(event) => onChange({ ...part, min: wholeNumber(event.target.value) || 1 })} aria-label={tr('goals.step_parts.how_many', 'How many')} className={field} />
      </label>
      {part.kind === 'file' ? <span role="group" aria-label={tr('goals.step_parts.takes', 'It takes')} className="flex flex-wrap gap-1">
        {ACCEPTS().map(([kind, label]) => <button key={kind} type="button" aria-pressed={accepts.includes(kind)} onClick={() => toggle(kind)}
          className={cn('rounded-full border px-2 py-0.5', accepts.includes(kind) ? 'border-brand/40 bg-brand-soft text-brand-ink' : 'border-border hover:text-foreground')}>{label}</button>)}
      </span> : null}
    </div>
  }
  if (part.kind === 'text') {
    return <label className="order-last flex w-full items-center gap-1.5 text-xs font-bold text-muted-foreground">{tr('goals.step_parts.word_limit', 'Word limit')}
      <input type="number" min={1} value={part.max_words ?? ''} placeholder="–" onChange={(event) => onChange({ ...part, max_words: wholeNumber(event.target.value) })} aria-label={tr('goals.step_parts.word_limit', 'Word limit')} className={cn(field, 'w-16')} />
    </label>
  }
  return null
}

/** Things to look at, as the materials editor shows them: links and library resources, never uploads (PB-08). */
export const lookAtToMaterials = (items: StepLookAt[] = []): StepMaterial[] => items.map((item) => ({ kind: item.kind, title: item.title, url: item.url, resource_uuid: item.resource_uuid || undefined }))
export const materialsToLookAt = (items: StepMaterial[]): StepLookAt[] => items.filter((item) => item.kind === 'link' || item.kind === 'resource')
  .map((item) => item.kind === 'resource' ? { kind: 'resource', resource_uuid: item.resource_uuid || null, title: item.title || '' } : { kind: 'link', url: item.url || '', title: item.title || '' })

/** A step's things to look at (PB-08): links or library resources; staff see which ones each learner opened. */
// eslint-disable-next-line no-unused-vars
export function LookAtEditor({ id, value, onChange, orgId, token }: { id: string; value: StepLookAt[]; onChange: (value: StepLookAt[]) => void; orgId?: number | null; token?: string }) {
  return <MaterialsEditor id={id} value={lookAtToMaterials(value)} onChange={(items) => onChange(materialsToLookAt(items))} orgId={orgId} token={token} uploads={false} addLabel={tr('goals.step_parts.add_link', 'Add link')} />
}
