// SPDX-License-Identifier: MIT
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FREE_LIMITS } from '~~/shared/utils/plans'
import { stubNitroGlobals } from './support/nitroGlobals'
import { renderSql } from './support/sql'

const db = vi.hoisted(() => {
  const answers = { subscriptions: [] as { seats: number | null }[], members: [] as { value: number }[], invitations: [] as { value: number }[] }
  const where = vi.fn(async (_condition: unknown, _table?: unknown): Promise<unknown[]> => [])
  const from = vi.fn((table: unknown) => ({ where: (condition: unknown) => where(condition, table) }))
  return { answers, where, from, select: vi.fn(() => ({ from })) }
})
vi.mock('~~/server/utils/db', () => ({ getDB: () => db }))

const schema = await import('~~/server/db/schema')
const { assertSeatDowngradeAllowed, assertSeatForNewMember, countSeatsInUse, organizationInvitationLimit, seatCapOf } = await import('~~/server/utils/seatLimit')

beforeAll(stubNitroGlobals)

beforeEach(() => {
  db.answers.subscriptions = []
  db.answers.members = []
  db.answers.invitations = []
  db.where.mockReset()
  db.where.mockImplementation(async (_condition: unknown, table?: unknown) =>
    table === schema.subscription
      ? db.answers.subscriptions
      : table === schema.invitation ? db.answers.invitations : db.answers.members)
})

describe('seatCapOf', () => {
  it('caps an organization without a subscription at the free tier\'s seats', () => {
    expect(seatCapOf([])).toBe(FREE_LIMITS.seats)
  })

  it('caps a subscribed organization at its purchased seats', () => {
    expect(seatCapOf([{ seats: 5 }])).toBe(5)
  })

  // The Stripe plugin may leave seats unset on a plan without seat pricing.
  it('counts a subscription without seats as one seat', () => {
    expect(seatCapOf([{ seats: null }])).toBe(1)
    expect(seatCapOf([{ seats: 0 }])).toBe(1)
  })

  it('keeps the largest purchase when several subscriptions hold seats', () => {
    expect(seatCapOf([{ seats: 2 }, { seats: 7 }])).toBe(7)
  })
})

describe('assertSeatForNewMember', () => {
  it('reads the organization\'s active, trialing and past due subscriptions', async () => {
    db.answers.subscriptions = [{ seats: 3 }]
    db.answers.members = [{ value: 2 }]

    await expect(assertSeatForNewMember('org-1')).resolves.toBeUndefined()

    const subscriptionCall = db.where.mock.calls.find(call => call[1] === schema.subscription)
    const { sql, params } = renderSql(subscriptionCall?.[0])
    expect(sql).toBe('("subscription"."reference_id" = $1 and "subscription"."status" in ($2, $3, $4))')
    expect(params).toEqual(['org-1', 'active', 'trialing', 'past_due'])
  })

  it('refuses a member once the members fill the seats, with the plugin\'s code', async () => {
    db.answers.subscriptions = [{ seats: 3 }]
    db.answers.members = [{ value: 3 }]

    await expect(assertSeatForNewMember('org-1')).rejects.toMatchObject({
      statusCode: 403,
      body: { code: 'ORGANIZATION_MEMBERSHIP_LIMIT_REACHED' }
    })
  })

  it('lets a free organization have its owner only', async () => {
    await expect(assertSeatForNewMember('org-1')).resolves.toBeUndefined()

    db.answers.members = [{ value: 1 }]
    await expect(assertSeatForNewMember('org-1')).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('organizationInvitationLimit', () => {
  // better-auth refuses when pending invitations >= the limit, so members
  // plus pending invitations may not exceed the seats.
  it('leaves room for the seats the members do not fill', async () => {
    db.answers.subscriptions = [{ seats: 5 }]
    db.answers.members = [{ value: 2 }]

    await expect(organizationInvitationLimit('org-1')).resolves.toBe(3)

    const memberCall = db.where.mock.calls.find(call => call[1] === schema.member)
    const { sql, params } = renderSql(memberCall?.[0])
    expect(sql).toBe('"member"."organization_id" = $1')
    expect(params).toEqual(['org-1'])
  })

  it('refuses any invitation from a free organization that has its owner', async () => {
    db.answers.members = [{ value: 1 }]

    await expect(organizationInvitationLimit('org-1')).resolves.toBe(0)
  })

  it('never answers below zero when members already exceed the seats', async () => {
    db.answers.subscriptions = [{ seats: 2 }]
    db.answers.members = [{ value: 4 }]

    await expect(organizationInvitationLimit('org-1')).resolves.toBe(0)
  })

  it('counts no members when the count row is missing', async () => {
    db.answers.subscriptions = [{ seats: 2 }]

    await expect(organizationInvitationLimit('org-1')).resolves.toBe(2)
  })
})

describe('countSeatsInUse', () => {
  it('adds the pending invitations to the members', async () => {
    db.answers.members = [{ value: 3 }]
    db.answers.invitations = [{ value: 2 }]

    await expect(countSeatsInUse('org-1')).resolves.toBe(5)

    const invitationCall = db.where.mock.calls.find(call => call[1] === schema.invitation)
    const { sql, params } = renderSql(invitationCall?.[0])
    // better-auth leaves an expired invitation pending: skip it.
    expect(sql).toBe('("invitation"."organization_id" = $1 and "invitation"."status" = $2 and "invitation"."expires_at" > $3)')
    expect(params.slice(0, 2)).toEqual(['org-1', 'pending'])
    expect(Date.parse(String(params[2]))).toBeGreaterThan(Date.now() - 60_000)
  })

  it('counts no invitations when the count row is missing', async () => {
    db.answers.members = [{ value: 1 }]

    await expect(countSeatsInUse('org-1')).resolves.toBe(1)
  })
})

describe('assertSeatDowngradeAllowed', () => {
  beforeEach(() => {
    db.answers.members = [{ value: 3 }]
    db.answers.invitations = [{ value: 1 }]
  })

  it('refuses a downgrade below members plus pending invitations', async () => {
    await expect(assertSeatDowngradeAllowed('org-1', 3, 5)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('(4)')
    })
  })

  it('lets a downgrade reach exactly the seats in use', async () => {
    await expect(assertSeatDowngradeAllowed('org-1', 4, 5)).resolves.toBeUndefined()
  })

  // An organization already over its seats must still be able to buy more.
  it('never refuses raising or keeping the seats, nor reads the count for it', async () => {
    await expect(assertSeatDowngradeAllowed('org-1', 2, 1)).resolves.toBeUndefined()
    await expect(assertSeatDowngradeAllowed('org-1', 2, 2)).resolves.toBeUndefined()
    expect(db.where).not.toHaveBeenCalled()
  })
})
