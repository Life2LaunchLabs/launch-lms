import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { FileList, blockFiles, fileBlocks } from '../ItemFiles'

const BLOCKS = [
  { block_type: 'text', data: { text: 'How I built it' } },
  { block_type: 'image', data: { asset_uuid: 'asset_photo', url: '/content/users/u/photo.jpg' } },
  { block_type: 'file', data: { asset_uuid: 'asset_report', url: '/content/users/u/report.pdf', name: 'Lab report', mime_type: 'application/pdf' } },
]

describe('C-2 files on projects and experiences', () => {
  test('a saved item keeps its files: read from the blocks and sent back by upload only', () => {
    const files = blockFiles(BLOCKS)
    expect(files).toEqual([{ asset_uuid: 'asset_report', url: '/content/users/u/report.pdf', name: 'Lab report', mime_type: 'application/pdf' }])
    // The server reads the link from the upload, so the page sends which upload it is and its name.
    expect(fileBlocks(files)).toEqual([{ block_type: 'file', data: { asset_uuid: 'asset_report', name: 'Lab report' } }])
  })

  test('a visitor sees each file as a link that opens it, and no bin', () => {
    const html = renderToStaticMarkup(<FileList files={blockFiles(BLOCKS)} />)
    expect(html).toContain('Lab report')
    expect(html).toContain('PDF')
    expect(html).toContain('target="_blank"')
    expect(html).not.toContain('Remove')
    expect(renderToStaticMarkup(<FileList files={[]} />)).toBe('')
  })
})
