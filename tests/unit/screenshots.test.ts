// SPDX-License-Identifier: MIT
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '../..')
const screenshotsDir = join(root, 'public/screenshots')

function textFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory())
      return textFiles(path)
    return /\.(?:vue|ts|md)$/.test(entry.name) ? [path] : []
  })
}

const sources = [join(root, 'README.md'), ...textFiles(join(root, 'app')), ...textFiles(join(root, 'docs'))]
  .map(file => readFileSync(file, 'utf8'))
  .join('\n')

const referenced = new Set([...sources.matchAll(/screenshots\/([^\s"'`)]+)/g)]
  .map(match => decodeURIComponent(match[1] ?? '')))

describe('public/screenshots', () => {
  it('holds only images the app or the docs reference', () => {
    const unused = readdirSync(screenshotsDir).filter(name => !referenced.has(name))

    expect(unused).toEqual([])
  })

  it('holds every image the app or the docs reference', () => {
    const missing = [...referenced].filter(name => !existsSync(join(screenshotsDir, name)))

    expect(missing).toEqual([])
  })

  it('serves the home page images as WebP', () => {
    const home = readFileSync(join(root, 'app/pages/index.vue'), 'utf8')
    const images = [...home.matchAll(/\/screenshots\/([^'"]+)/g)].map(match => match[1])

    expect(images.length).toBeGreaterThan(0)
    expect(images.filter(name => !name?.endsWith('.webp'))).toEqual([])
  })
})
