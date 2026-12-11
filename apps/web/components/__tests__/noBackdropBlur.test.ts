// Screen flicker fix: tests named after the rules they prove.
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const DIRS = ['app', 'components', 'styles']
const SOURCE = /\.(tsx?|css)$/

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === '__tests__') return []
    return statSync(path).isDirectory() ? files(path) : SOURCE.test(name) ? [path] : []
  })
}

describe('rendering', () => {
  // A backdrop blur re-blurs whatever is behind it on every frame. Over scrolling shelves, swiping
  // carousels and photos, Chrome on a busy graphics card (a video call running) dropped those layers
  // and flashed the screen black. Pills, bars and overlays use a nearly solid background instead.
  test('nothing blurs what is behind it (no backdrop-filter, no backdrop-blur)', () => {
    const found = DIRS.flatMap((dir) => files(join(ROOT, dir))).flatMap((path) =>
      readFileSync(path, 'utf8').split('\n').flatMap((line, i) =>
        /backdrop-blur|backdrop-filter/.test(line) ? [`${relative(ROOT, path)}:${i + 1}`] : []))
    expect(found).toEqual([])
  })
})
