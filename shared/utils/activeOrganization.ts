// SPDX-License-Identifier: MIT

/**
 * The active organization id of a better-auth session, or null. The
 * organization plugin adds `activeOrganizationId` to the session at run time
 * without it appearing in the inferred session type, so read it through a
 * guard rather than a cast.
 */
export function activeOrganizationIdOf(session: unknown): string | null {
  if (typeof session !== 'object' || session === null || !('activeOrganizationId' in session))
    return null
  const { activeOrganizationId } = session
  return typeof activeOrganizationId === 'string' && activeOrganizationId !== '' ? activeOrganizationId : null
}
