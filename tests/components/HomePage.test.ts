// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import HomePage from '~/pages/index.vue'

// The screenshot tabs must not flash on first open: every image is in the DOM
// from the start, fetched eagerly, with its size declared so the browser
// reserves its box before the file arrives.

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('en') }))
mockNuxtImport('useAuth', () => () => ({ loggedIn: ref(false) }))

async function mountPage() {
  return mountSuspended(HomePage)
}

describe('home page screenshots', () => {
  it('renders every tab image up front, eagerly loaded and sized', async () => {
    const wrapper = await mountPage()

    // Desktop tabs only; the mobile accordion repeats the same images.
    const images = wrapper.findAll('[role="tabpanel"] img')

    expect(images.map(image => image.attributes('src'))).toEqual([
      '/screenshots/dashboard.webp',
      '/screenshots/users.webp',
      '/screenshots/subscription.webp',
      '/screenshots/pricing.webp',
      '/screenshots/signin.webp'
    ])
    for (const image of images) {
      expect(image.attributes('loading')).toBeUndefined()
      expect(Number(image.attributes('width'))).toBeGreaterThan(0)
      expect(Number(image.attributes('height'))).toBeGreaterThan(0)
    }
  })

  it('renders every accordion image up front on small screens', async () => {
    const wrapper = await mountPage()

    expect(wrapper.findAll('[data-testid="screenshots-accordion"] img')).toHaveLength(5)
  })
})

describe('home page calls to action', () => {
  it('sends guests to sign in and never to a third-party host', async () => {
    const wrapper = await mountPage()

    const hrefs = wrapper.findAll('a').map(a => a.attributes('href'))
    expect(hrefs).toContain('/signin')
    expect(hrefs).not.toContain('/dashboard')
    const external = hrefs.filter(href => href?.startsWith('http'))
    expect(external.every(href => href === useRuntimeConfig().public.appRepo)).toBe(true)
    const sources = wrapper.findAll('img').map(img => img.attributes('src'))
    expect(sources.every(src => src?.startsWith('/screenshots/'))).toBe(true)
  })
})
