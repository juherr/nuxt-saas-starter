// SPDX-License-Identifier: MIT
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { callRoute, stubNitroGlobals } from './support/nitroGlobals'

const countSeatsInUse = vi.hoisted(() => vi.fn(async (_organizationId: string) => 0))
const selectActiveSubscription = vi.hoisted(() => vi.fn())
const updateSubscription = vi.hoisted(() => vi.fn())

vi.mock('~~/server/utils/organizationAccess', () => ({
  requireAuthSession: async () => ({ user: { id: 'u1' } }),
  requireOrganizationRole: async () => ({ userId: 'u1', organizationId: 'org-a', role: 'owner' })
}))
vi.mock('~~/server/utils/billing', () => ({
  findOrganization: async () => ({ id: 'org-a', stripeCustomerId: 'cus_a' }),
  selectActiveSubscription
}))
vi.mock('~~/server/utils/db', () => ({
  useDB: async () => ({ update: () => ({ set: () => ({ where: async () => undefined }) }) })
}))
vi.mock('~~/server/utils/stripe', () => ({
  createStripeClient: () => ({ subscriptions: { update: updateSubscription } })
}))
vi.mock('~~/server/utils/seatLimit', () => ({ countSeatsInUse }))
vi.mock('~~/server/utils/stripeEmails', () => ({ sendSubscriptionUpdatedEmail: vi.fn() }))

beforeAll(stubNitroGlobals)

const load = () => import('~~/server/api/stripe/update-seats.post')

describe('the update-seats seat floor', () => {
  beforeEach(() => {
    countSeatsInUse.mockReset()
    selectActiveSubscription.mockReset().mockResolvedValue({
      id: 'sub_a',
      status: 'active',
      items: { data: [{ id: 'si_a', quantity: 5 }] }
    })
    updateSubscription.mockReset().mockResolvedValue({ id: 'sub_a', status: 'active', trial_end: null, items: { data: [{ quantity: 3 }] } })
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('refuses fewer seats than the members and pending invitations, before Stripe', async () => {
    countSeatsInUse.mockResolvedValue(4)

    const error = await callRoute(load, { organizationId: 'org-a', seats: 3 }).then(() => undefined, (failure: unknown) => failure)

    expect(error).toMatchObject({ statusCode: 400 })
    expect(String((error as Error).message)).toContain('(4)')
    expect(countSeatsInUse).toHaveBeenCalledWith('org-a')
    expect(selectActiveSubscription).not.toHaveBeenCalled()
    expect(updateSubscription).not.toHaveBeenCalled()
  })

  it('lets the seats go down to exactly the seats in use', async () => {
    countSeatsInUse.mockResolvedValue(3)

    await expect(callRoute(load, { organizationId: 'org-a', seats: 3 })).resolves.toMatchObject({ success: true, seats: 3 })
    expect(updateSubscription).toHaveBeenCalledWith('sub_a', expect.objectContaining({
      items: [expect.objectContaining({ id: 'si_a', quantity: 3 })]
    }))
  })
})
