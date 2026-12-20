// SPDX-License-Identifier: MIT
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { callRoute, stubNitroGlobals } from './support/nitroGlobals'

const assertSeatDowngradeAllowed = vi.hoisted(() => vi.fn(async (_organizationId: string, _seats: number, _currentSeats: number) => {}))
const selectActiveSubscription = vi.hoisted(() => vi.fn())
const updateSubscription = vi.hoisted(() => vi.fn())
const createPreview = vi.hoisted(() => vi.fn())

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
  createStripeClient: () => ({ subscriptions: { update: updateSubscription }, invoices: { createPreview } })
}))
vi.mock('~~/server/utils/seatLimit', () => ({ assertSeatDowngradeAllowed }))
vi.mock('~~/server/utils/stripeEmails', () => ({ sendSubscriptionUpdatedEmail: vi.fn() }))

beforeAll(stubNitroGlobals)

const refused = Object.assign(new Error('You cannot reduce seats below your current members and pending invitations (4).'), { statusCode: 400 })

const routes = {
  'update-seats': {
    load: () => import('~~/server/api/stripe/update-seats.post'),
    stripeCall: updateSubscription
  },
  'preview-seat-change': {
    load: () => import('~~/server/api/stripe/preview-seat-change.post'),
    stripeCall: createPreview
  }
}

describe.each(Object.entries(routes))('the %s seat floor', (_name, route) => {
  beforeEach(() => {
    assertSeatDowngradeAllowed.mockReset().mockResolvedValue(undefined)
    selectActiveSubscription.mockReset().mockResolvedValue({
      id: 'sub_a',
      status: 'active',
      items: { data: [{ id: 'si_a', quantity: 5, price: { recurring: { interval: 'month' } } }] }
    })
    updateSubscription.mockReset().mockResolvedValue({ id: 'sub_a', status: 'active', trial_end: null, items: { data: [{ quantity: 3 }] } })
    createPreview.mockReset().mockResolvedValue({ lines: { data: [] } })
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('checks the requested seats against the current quantity', async () => {
    await callRoute(route.load, { organizationId: 'org-a', seats: 3 }).catch(() => undefined)

    expect(assertSeatDowngradeAllowed).toHaveBeenCalledWith('org-a', 3, 5)
  })

  it('stops before Stripe previews or applies a refused downgrade', async () => {
    assertSeatDowngradeAllowed.mockRejectedValue(refused)

    await expect(callRoute(route.load, { organizationId: 'org-a', seats: 3 })).rejects.toBe(refused)
    expect(route.stripeCall).not.toHaveBeenCalled()
  })
})
