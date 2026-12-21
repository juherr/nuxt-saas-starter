// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OgImageSaas from '~/components/OgImage/Saas.takumi.vue'

// The Open Graph card is drawn at build: the font family must name a CJK
// font for ja and zh-CN, and the footer shows the site's host.

const { site } = vi.hoisted(() => ({ site: { url: 'https://saas.example.com' as string | undefined } }))

mockNuxtImport('useSiteConfig', () => () => site)

afterEach(() => {
  site.url = 'https://saas.example.com'
})

const props = { headline: 'Nuxt SaaS Starter', title: 'Launch your SaaS', description: 'Auth and billing included' }

describe('og image card', () => {
  it('renders the headline, title, description and site host', async () => {
    const wrapper = await mountSuspended(OgImageSaas, { props })

    expect(wrapper.text()).toContain('Nuxt SaaS Starter')
    expect(wrapper.text()).toContain('Launch your SaaS')
    expect(wrapper.text()).toContain('Auth and billing included')
    expect(wrapper.text()).toContain('saas.example.com')
    expect(wrapper.text()).not.toContain('https://')
  })

  it('hides the host when no site URL is set', async () => {
    site.url = undefined
    const wrapper = await mountSuspended(OgImageSaas, { props })

    expect(wrapper.text()).not.toContain('saas.example.com')
  })

  it.each([
    [undefined, 'Inter'],
    ['fr', 'Inter'],
    ['ja', '"Noto Sans JP", Inter'],
    ['zh-CN', '"Noto Sans SC", Inter']
  ])('uses the %s font family', async (locale, fontFamily) => {
    const wrapper = await mountSuspended(OgImageSaas, { props: { ...props, locale } })

    expect(wrapper.find('div').attributes('style')).toBe(`font-family: ${fontFamily};`)
  })
})
