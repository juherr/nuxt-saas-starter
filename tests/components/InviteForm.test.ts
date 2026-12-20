import type { VueWrapper } from '@vue/test-utils'
// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { createError, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import messages from '~/components/members/InviteForm.i18n.json'
import InviteForm from '~/components/members/InviteForm.vue'

// Without a Stripe subscription an organization is capped at
// FREE_LIMITS.seats (its owner): inviting anyone else opens the upgrade
// dialog instead of sending the invitation. The page shows the form when
// its own subscription data says Pro, while the session's subscription can
// still be empty.

const { inviteMember, toastAdd, authState } = vi.hoisted(() => ({
  inviteMember: vi.fn(),
  toastAdd: vi.fn(),
  authState: { subscription: null as null | { status: string, plan: string, seats: number } }
}))

mockNuxtImport('useToast', () => () => ({ add: toastAdd }))
mockNuxtImport('usePaymentStatus', () => () => ({
  hasUsedTrial: ref(false),
  isPaymentFailed: ref(false),
  organizationId: ref('org-1')
}))
mockNuxtImport('useAuth', () => () => ({
  organization: { inviteMember },
  user: ref({ id: 'user-1' }),
  activeStripeSubscription: ref(authState.subscription),
  fetchSession: async () => {},
  refreshActiveOrg: async () => {},
  useActiveOrganization: () => ref({
    data: {
      id: 'org-1',
      slug: 'acme',
      invitations: [],
      members: [{ id: 'member-1', userId: 'user-1', role: 'owner' }]
    }
  })
}))

describe('invite form on a free organization', () => {
  beforeEach(() => {
    inviteMember.mockReset()
    toastAdd.mockReset()
  })

  it('opens the upgrade dialog instead of inviting past the free seat', async () => {
    const wrapper = await mountSuspended(InviteForm, { props: { canManage: true, isPro: true } })

    await wrapper.find('input[type="email"]').setValue('colleague@example.com')
    const send = wrapper.findAllComponents({ name: 'UButton' }).find(b => b.text().includes('Send Invite'))
    await send?.trigger('click')
    await flushPromises()

    expect(inviteMember).not.toHaveBeenCalled()
    expect(wrapper.findComponent({ name: 'BillingUpgradeModal' }).props('open')).toBe(true)
    expect(document.body.textContent).toContain('Priority support')
  })

  it('reports a checkout that fails to start', async () => {
    const wrapper = await mountSuspended(InviteForm, { props: { canManage: true } })

    wrapper.findComponent({ name: 'BillingUpgradeModal' }).vm.$emit('upgraded')
    await vi.waitFor(() => expect(toastAdd).toHaveBeenCalled())

    expect(toastAdd.mock.calls.at(-1)?.[0]).toMatchObject({ title: 'Failed to start checkout', color: 'error' })
  })

  it('lists the translated plan features in the upgrade dialog', async () => {
    const wrapper = await mountSuspended(InviteForm, { props: { canManage: true } })

    await wrapper.findAllComponents({ name: 'UButton' }).find(b => b.text().includes('Upgrade'))?.trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('API access')
    expect(document.body.textContent).not.toContain('plans.features.')
    expect(wrapper.text()).toContain('Upgrade to Pro to collaborate with your team')
    expect(wrapper.text()).not.toContain('inviteForm.')
  })
})

// Every key path of an i18n object, so a locale missing a string fails here
// instead of falling back to English at run time.
function keyPaths(node: unknown, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null)
    return [prefix]
  return Object.entries(node).flatMap(([key, value]) => keyPaths(value, prefix ? `${prefix}.${key}` : key))
}

describe('invite form translations', () => {
  it.each(Object.keys(messages))('%s has every English key', (locale) => {
    expect(keyPaths(messages[locale as keyof typeof messages]).sort()).toEqual(keyPaths(messages.en).sort())
  })
})

describe('invite form seat dialog on a paid organization', () => {
  const toastTitles = () => toastAdd.mock.calls.map(([toast]) => (toast as { title: string }).title)
  const lastToast = () => toastAdd.mock.calls.at(-1)?.[0]

  function button(wrapper: VueWrapper, label: string) {
    const found = wrapper.findAllComponents({ name: 'UButton' }).find(b => b.text().includes(label) || b.props('label') === label)
    if (!found)
      throw new Error(`no ${label} button`)
    return found
  }

  function answer(path: string, handler: () => unknown) {
    registerEndpoint(path, { method: 'POST', handler, once: true })
  }

  // Every seat is taken (one purchased, the owner holds it), so inviting
  // anyone opens the add-seat dialog.
  async function openSeatDialog() {
    const wrapper = await mountSuspended(InviteForm, { props: { canManage: true, isPro: true } })
    await wrapper.find('input[type="email"]').setValue('colleague@example.com')
    await button(wrapper, 'Send Invite').trigger('click')
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    authState.subscription = { status: 'active', plan: 'pro-monthly', seats: 1 }
    toastAdd.mockReset()
  })

  afterEach(() => {
    authState.subscription = null
  })

  it('sends an invitation while a seat is free, and reports a refused one', async () => {
    authState.subscription = { status: 'active', plan: 'pro-monthly', seats: 3 }
    inviteMember.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'already invited' } })
    const wrapper = await mountSuspended(InviteForm, { props: { canManage: true, isPro: true } })

    await wrapper.find('input[type="email"]').setValue('colleague@example.com')
    await button(wrapper, 'Send Invite').trigger('click')
    await flushPromises()
    expect(lastToast()).toMatchObject({ title: 'Invitation sent' })

    await wrapper.find('input[type="email"]').setValue('colleague@example.com')
    await button(wrapper, 'Send Invite').trigger('click')
    await flushPromises()
    expect(lastToast()).toMatchObject({ title: 'Error inviting member', description: 'already invited' })
  })

  it('reports a preview that fails to load', async () => {
    answer('/api/stripe/preview-seat-change', () => {
      throw createError({ statusCode: 500 })
    })

    await openSeatDialog()

    expect(inviteMember).not.toHaveBeenCalled()
    expect(toastTitles()).toEqual(['Error loading preview'])
  })

  it('shows the server reason when the preview is refused', async () => {
    registerEndpoint('/api/stripe/preview-seat-change', {
      method: 'POST',
      once: true,
      handler: (event) => {
        setResponseStatus(event, 400)
        return { message: 'Seat limit reached' }
      }
    })

    await openSeatDialog()

    expect(lastToast()).toMatchObject({ title: 'Error loading preview', description: 'Seat limit reached' })
  })

  it('adds a seat and tells the new seat count', async () => {
    answer('/api/stripe/preview-seat-change', () => ({ amountDue: 0 }))
    answer('/api/stripe/update-seats', () => ({}))
    const wrapper = await openSeatDialog()

    await button(wrapper, 'Add Seat & Pay').trigger('click')
    await flushPromises()

    expect(lastToast()).toMatchObject({ title: 'Seat added successfully', description: 'You now have 2 seats.' })
  })

  it('offers to update the card after a declined payment, and reports a portal failure', async () => {
    answer('/api/stripe/preview-seat-change', () => ({ amountDue: 0 }))
    answer('/api/stripe/update-seats', () => {
      throw createError({ statusCode: 402 })
    })
    answer('/api/stripe/portal', () => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await openSeatDialog()

    await button(wrapper, 'Add Seat & Pay').trigger('click')
    await flushPromises()
    expect(lastToast()).toMatchObject({
      title: 'Failed to add seat',
      description: 'Your card was declined. Please update your payment method.'
    })

    await button(wrapper, 'Update Payment Method').trigger('click')
    await flushPromises()
    expect(lastToast()).toMatchObject({ title: 'Failed to open billing portal' })
  })
})
