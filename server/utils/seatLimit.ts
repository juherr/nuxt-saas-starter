// SPDX-License-Identifier: MIT
import { APIError } from 'better-auth/api'
import { and, count, eq, gt, inArray } from 'drizzle-orm'
import { invitation, member, subscription } from '~~/server/db/schema'
import { FREE_LIMITS } from '~~/shared/utils/plans'
import { getDB } from './db'

/**
 * Statuses whose subscription holds the organization's seats. `past_due` keeps
 * them during Stripe's payment retries, as the members page keeps the plan.
 */
const SEAT_HOLDING_STATUSES = ['active', 'trialing', 'past_due']

/**
 * Seat cap of an organization from its seat-holding subscriptions: the free
 * tier's `FREE_LIMITS.seats` without one, else the purchased seats (at least
 * one). `null` means no cap.
 */
export function seatCapOf(subscriptions: readonly { seats: number | null }[]): number | null {
  if (subscriptions.length === 0) {
    return FREE_LIMITS.seats
  }
  return Math.max(...subscriptions.map(row => row.seats || 1))
}

async function organizationSeatCap(organizationId: string): Promise<number | null> {
  const rows = await getDB()
    .select({ seats: subscription.seats })
    .from(subscription)
    .where(and(eq(subscription.referenceId, organizationId), inArray(subscription.status, SEAT_HOLDING_STATUSES)))
  return seatCapOf(rows)
}

async function countOrganizationMembers(organizationId: string): Promise<number> {
  const [row] = await getDB()
    .select({ value: count() })
    .from(member)
    .where(eq(member.organizationId, organizationId))
  return row?.value ?? 0
}

/**
 * Run before a member is added or an invitation accepted (organization hooks
 * `beforeAddMember`, `beforeAcceptInvitation`): refuses with the plugin's own
 * ORGANIZATION_MEMBERSHIP_LIMIT_REACHED once the members fill the seats. A
 * hook rather than `membershipLimit`, whose function form makes better-auth
 * list at most 100 members.
 */
export async function assertSeatForNewMember(organizationId: string): Promise<void> {
  const [cap, members] = await Promise.all([
    organizationSeatCap(organizationId),
    countOrganizationMembers(organizationId)
  ])
  if (cap !== null && members >= cap) {
    throw new APIError('FORBIDDEN', {
      code: 'ORGANIZATION_MEMBERSHIP_LIMIT_REACHED',
      message: 'Organization membership limit reached'
    })
  }
}

/**
 * better-auth `invitationLimit`, compared with the pending invitations: a new
 * invitation is refused (INVITATION_LIMIT_REACHED) once members plus pending
 * invitations fill the seats, the count the invite form makes.
 */
export async function organizationInvitationLimit(organizationId: string): Promise<number> {
  const [cap, members] = await Promise.all([
    organizationSeatCap(organizationId),
    countOrganizationMembers(organizationId)
  ])
  return cap === null ? Number.POSITIVE_INFINITY : Math.max(0, cap - members)
}

/**
 * Seats the organization uses: its members plus its pending invitations that
 * have not expired (better-auth leaves an expired one `pending`, and its own
 * invitation limit skips it too).
 */
export async function countSeatsInUse(organizationId: string): Promise<number> {
  const [members, [pending]] = await Promise.all([
    countOrganizationMembers(organizationId),
    getDB()
      .select({ value: count() })
      .from(invitation)
      .where(and(
        eq(invitation.organizationId, organizationId),
        eq(invitation.status, 'pending'),
        gt(invitation.expiresAt, new Date())
      ))
  ])
  return members + (pending?.value ?? 0)
}

/**
 * Refuses (400) a seat downgrade below the seats in use, before Stripe is
 * asked to preview or apply it. Raising the seats, or keeping them, is never
 * refused, even when they stay below the seats in use.
 */
export async function assertSeatDowngradeAllowed(organizationId: string, seats: number, currentSeats: number): Promise<void> {
  if (seats >= currentSeats) {
    return
  }
  const seatsInUse = await countSeatsInUse(organizationId)
  if (seats < seatsInUse) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Seats below the members and pending invitations',
      message: `You cannot reduce seats below your current members and pending invitations (${seatsInUse}). Remove members or revoke invitations first.`
    })
  }
}
