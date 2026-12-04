'use client'

import { FileText, Plus, Trash2 } from 'lucide-react'

import MediaPickerDialog from '@components/Objects/Media/MediaPickerDialog'
import { type MediaAsset } from '@services/media/library'
import { normalizeMediaUrl } from '@services/media/media'
import type { Setter } from './inplace'

import { tr } from '@/lib/tr'
// Files on a project or experience (C-2): PDFs and documents next to its photos, each one of the learner's own
// uploads. The server reads a file's link and name from the upload, so the page only sends which upload it is.

/** One file on an item. */
export type ItemFile = { asset_uuid: string; url: string; name: string; mime_type?: string }

type Block = { block_type: string; data: Record<string, any> }

export function blockFiles(blocks: Block[] = []): ItemFile[] {
  return blocks.filter((block) => block.block_type === 'file').map((block) => ({ asset_uuid: String(block.data.asset_uuid || ''), url: String(block.data.url || ''), name: String(block.data.name || ''), mime_type: String(block.data.mime_type || '') }))
}

export const fileBlocks = (files: ItemFile[]) => files.map((file) => ({ block_type: 'file', data: { asset_uuid: file.asset_uuid, name: file.name } }))

function kindOf(file: ItemFile): string {
  if (file.mime_type === 'application/pdf' || /\.pdf$/i.test(file.url)) return 'PDF'
  return tr('portfolio.item_files.document', 'Document')
}

/** The files as rows that open them; with onRemove, each row also has a bin. */
export function FileList({ files, onRemove }: { files: ItemFile[]; onRemove?: Setter<ItemFile> }) {
  if (!files.length) return null
  return <ul className="grid gap-2" data-item-files>
    {files.map((file) => <li key={file.asset_uuid} className="flex min-w-0 items-center gap-3 rounded-2xl border-2 border-border bg-card p-2.5 pr-2">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><FileText className="h-5 w-5" /></span>
      <a href={normalizeMediaUrl(file.url)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        <span className="block truncate text-[15px] font-bold">{file.name || tr('portfolio.item_files.file', 'File')}</span>
        <span className="block text-xs font-semibold text-muted-foreground">{kindOf(file)}</span>
      </a>
      {onRemove ? <button type="button" aria-label={tr('portfolio.item_files.remove_name', 'Remove {{name}}', { name: file.name || tr('portfolio.item_files.file', 'File') })} onClick={() => onRemove(file)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-4 w-4" /></button> : null}
    </li>)}
  </ul>
}

/** Files on an item being edited: remove any, or add one from the learner's uploads. */
export function FilePicker({ files, setFiles, userId, token, open, setOpen }: { files: ItemFile[]; setFiles: Setter<ItemFile[]>; userId: number; token?: string; open: boolean; setOpen: Setter<boolean> }) {
  function add(asset: MediaAsset) {
    if (!files.some((file) => file.asset_uuid === asset.asset_uuid)) setFiles([...files, { asset_uuid: asset.asset_uuid, url: asset.url, name: asset.title || asset.filename || '', mime_type: asset.mime_type || '' }])
    setOpen(false)
  }
  return <>
    <FileList files={files} onRemove={(gone) => setFiles(files.filter((file) => file.asset_uuid !== gone.asset_uuid))} />
    <button type="button" onClick={() => setOpen(true)} className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border text-sm font-bold text-muted-foreground hover:border-[var(--org-primary-color)] hover:text-foreground"><Plus className="h-4 w-4" />{tr('portfolio.item_files.add_a_file', 'Add a file')}</button>
    <MediaPickerDialog open={open} onOpenChange={setOpen} title={tr('portfolio.item_files.add_a_file', 'Add a file')} description={tr('portfolio.item_files.upload_a_pdf_or_choose', 'Upload a PDF or choose one you’ve used before.')} owner={{ type: 'user', id: userId }} mediaType="document" accessToken={token} onSave={add} />
  </>
}
