// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import InviteForm from '~/components/members/InviteForm.vue'

// Without a Stripe subscription an organization is capped at
// FREE_LIMITS.seats (its owner): inviting anyone else opens the upgrade
// dialog instead of sending the invitation. The page shows the form when
// its own subscription data says Pro, while the session's subscription can
// still be empty.

const { inviteMember } = vi.hoisted(() => ({ inviteMember: vi.fn() }))

mockNuxtImport('useToast', () => () => ({ add: vi.fn() }))
mockNuxtImport('usePaymentStatus', () => () => ({
  hasUsedTrial: ref(false),
  isPaymentFailed: ref(false),
  organizationId: ref('org-1')
}))
mockNuxtImport('useAuth', () => () => ({
  organization: { inviteMember },
  user: ref({ id: 'user-1' }),
  activeStripeSubscription: ref(null),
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

  it('lists the translated plan features in the upgrade dialog', async () => {
    const wrapper = await mountSuspended(InviteForm, { props: { canManage: true } })

    await wrapper.findAllComponents({ name: 'UButton' }).find(b => b.text().includes('Upgrade'))?.trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('API access')
    expect(document.body.textContent).not.toContain('plans.features.')
  })
})
