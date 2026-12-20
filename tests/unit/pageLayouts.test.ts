// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '../..')
const pagesDir = join(root, 'app/pages')
const layoutsDir = join(root, 'app/layouts')

function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory())
      return vueFiles(path)
    return entry.name.endsWith('.vue') ? [path] : []
  })
}

const layouts = new Set(readdirSync(layoutsDir)
  .filter(name => name.endsWith('.vue'))
  .map(name => name.slice(0, -'.vue'.length)))

const pageLayouts = vueFiles(pagesDir).flatMap((file) => {
  const match = /\blayout:\s*['"]([^'"]+)['"]/.exec(readFileSync(file, 'utf8'))
  return match?.[1] ? [{ page: relative(root, file), layout: match[1] }] : []
})

describe('page layouts', () => {
  it('finds the pages that name a layout', () => {
    expect(pageLayouts.length).toBeGreaterThan(0)
  })

  it.each(pageLayouts)('$page uses the existing layout $layout', ({ layout }) => {
    expect(layouts).toContain(layout)
  })

  it('renders onboarding inside the default layout', () => {
    expect(pageLayouts).toContainEqual({ page: 'app/pages/onboarding.vue', layout: 'default' })
  })
})
