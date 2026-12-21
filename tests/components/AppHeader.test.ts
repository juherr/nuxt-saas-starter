// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import AppHeader from '~/layouts/components/AppHeader.vue'

// The marketing header is session-aware only through useAuth: guests get the
// sign-in and sign-up CTAs, signed-in users the dashboard and their menu.

const { authState } = vi.hoisted(() => ({
  authState: {
    loggedIn: false,
    user: null as null | { name: string, role?: string, image?: string | null }
  }
}))

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('en'), locales: ref([]), setLocale: () => {} }))
mockNuxtImport('useAuth', () => () => ({
  loggedIn: ref(authState.loggedIn),
  user: ref(authState.user),
  signOut: () => {}
}))

afterEach(() => {
  authState.loggedIn = false
  authState.user = null
  useRuntimeConfig().public.appRepo = 'https://github.com/juherr/nuxt-saas-starter'
})

describe('app header', () => {
  it('shows sign in and sign up to guests', async () => {
    const wrapper = await mountSuspended(AppHeader)

    expect(wrapper.find('[data-testid="header-signin"]').attributes('href')).toBe('/signin')
    expect(wrapper.find('[data-testid="header-signup"]').attributes('href')).toBe('/signup')
    expect(wrapper.find('[data-testid="header-dashboard"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-account"]').exists()).toBe(false)
  })

  it('shows the dashboard and the account menu to signed-in users', async () => {
    authState.loggedIn = true
    authState.user = { name: 'Ada', role: 'user' }

    const wrapper = await mountSuspended(AppHeader)

    expect(wrapper.find('[data-testid="header-dashboard"]').attributes('href')).toBe('/dashboard')
    expect(wrapper.find('[data-testid="header-account"]').text()).toContain('Ada')
    expect(wrapper.find('[data-testid="header-signin"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-signup"]').exists()).toBe(false)
  })

  it('links the docs entry to the configured repository in a new tab', async () => {
    useRuntimeConfig().public.appRepo = 'https://github.com/acme/saas'

    const wrapper = await mountSuspended(AppHeader)

    const docs = wrapper.find('a[href="https://github.com/acme/saas"]')
    expect(docs.exists()).toBe(true)
    expect(docs.attributes('target')).toBe('_blank')
  })

  it('never links to the template or to a mock auth page', async () => {
    const wrapper = await mountSuspended(AppHeader)

    const hrefs = wrapper.findAll('a').map(a => a.attributes('href'))
    expect(hrefs).not.toContain('/login')
    expect(hrefs.some(href => href?.includes('nuxt-ui-templates'))).toBe(false)
  })
})
