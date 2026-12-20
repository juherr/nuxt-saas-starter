// SPDX-License-Identifier: MIT
import { and, count, eq, inArray } from 'drizzle-orm'
import { member, subscription } from '~~/server/db/schema'
import { FREE_LIMITS } from '~~/shared/utils/plans'
import { getDB } from './db'

/** Statuses whose subscription holds the organization's seats, as the invite form reads them. */
const SEAT_HOLDING_STATUSES = ['active', 'trialing']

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
 * better-auth `membershipLimit`: accepting an invitation or adding a member
 * is refused (ORGANIZATION_MEMBERSHIP_LIMIT_REACHED) once the members fill
 * the seats.
 */
export async function organizationMembershipLimit(organizationId: string): Promise<number> {
  return await organizationSeatCap(organizationId) ?? Number.POSITIVE_INFINITY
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
