// SPDX-License-Identifier: MIT
import type { H3Event } from 'h3'
import type { OrgPermissionRequest, OrgRole } from '~~/shared/utils/permissions'
import { and, eq } from 'drizzle-orm'
import { member as memberTable } from '~~/server/db/schema'
import { getAuthSession } from '~~/server/utils/auth'
import { useDB } from '~~/server/utils/db'
import { hasOrgRole, orgRolesGrant } from '~~/shared/utils/permissions'

/*
 * Authorization guards of the routes that act on an organization: the
 * caller must be signed in and a member with the right role or permission.
 */

type AuthSession = NonNullable<Awaited<ReturnType<typeof getAuthSession>>>

const sessionsByEvent = new WeakMap<H3Event, AuthSession>()

/**
 * Requires a signed-in user and answers 401 otherwise. Routes call it
 * before reading their input, so an anonymous caller never gets a 400.
 * The session is kept for the rest of the request, so a later
 * `requireOrganizationRole` on the same event does not look it up again.
 */
export async function requireAuthSession(event: H3Event): Promise<AuthSession> {
  const known = sessionsByEvent.get(event)
  if (known) {
    return known
  }

  const session = await getAuthSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  sessionsByEvent.set(event, session)
  return session
}

/**
 * Requires a signed-in member of the organization whose stored role passes
 * `allows`. Anonymous callers get 401. A non-member and a member refused by
 * `allows` get the same 403, so the answer does not reveal membership.
 */
async function requireOrganizationMember(
  event: H3Event,
  organizationId: string,
  allows: (role: string) => boolean
) {
  const session = await requireAuthSession(event)

  const db = await useDB()
  const member = await db.query.member.findFirst({
    where: and(
      eq(memberTable.organizationId, organizationId),
      eq(memberTable.userId, session.user.id)
    )
  })

  if (!member || !allows(member.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  return { session, member }
}

/**
 * Requires a signed-in user who is a member of the organization and, when
 * `roles` is given, whose stored role, a single role or a role list such
 * as `owner,admin`, holds at least one of them. Casing must still match.
 * Without `roles`, any membership passes, whatever its role value.
 * Anonymous callers get 401. A non-member and a member with another role
 * get the same 403, so the answer does not reveal membership.
 */
export function requireOrganizationRole(
  event: H3Event,
  organizationId: string,
  roles?: readonly OrgRole[]
) {
  return requireOrganizationMember(event, organizationId, role => !roles || hasOrgRole(role, roles))
}

/**
 * Requires a signed-in member of the organization whose stored role is
 * granted `request` by the organization access control (`ac`), the model
 * better-auth's own organization and API key endpoints check: see
 * `orgRolesGrant`. Anonymous callers get 401; a non-member and a member
 * without the permission get the same 403.
 */
export function requireOrganizationPermission(
  event: H3Event,
  organizationId: string,
  request: OrgPermissionRequest
) {
  return requireOrganizationMember(event, organizationId, role => orgRolesGrant(role, request))
}
