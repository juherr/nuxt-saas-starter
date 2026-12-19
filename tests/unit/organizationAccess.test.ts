// SPDX-License-Identifier: MIT
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubNitroGlobals } from './support/nitroGlobals'

const getAuthSession = vi.hoisted(() => vi.fn())
const findMember = vi.hoisted(() => vi.fn())

vi.mock('~~/server/utils/auth', () => ({ getAuthSession }))
vi.mock('~~/server/utils/db', () => ({
  useDB: async () => ({ query: { member: { findFirst: findMember } } })
}))

beforeAll(stubNitroGlobals)

const loadOrganizationAccess = () => import('~~/server/utils/organizationAccess')

describe('requireOrganizationRole', () => {
  // A fresh event per test: the session is cached per event object.
  let event: never

  beforeEach(() => {
    event = {} as never
    getAuthSession.mockReset().mockResolvedValue({ user: { id: 'u1' } })
    findMember.mockReset().mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role: 'owner' })
  })

  it('refuses an anonymous caller with 401', async () => {
    getAuthSession.mockResolvedValue(null)
    const { requireOrganizationRole } = await loadOrganizationAccess()

    await expect(requireOrganizationRole(event, 'org-a', ['owner']))
      .rejects
      .toMatchObject({ statusCode: 401 })
    expect(findMember).not.toHaveBeenCalled()
  })

  it('answers the same 403 to a non-member and to a member without the required role', async () => {
    const { requireOrganizationRole } = await loadOrganizationAccess()

    findMember.mockResolvedValue(undefined)
    const nonMember = await requireOrganizationRole(event, 'org-a', ['owner']).catch(e => e)

    findMember.mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role: 'member' })
    const wrongRole = await requireOrganizationRole(event, 'org-a', ['owner']).catch(e => e)

    expect(nonMember).toMatchObject({ statusCode: 403, statusMessage: 'Forbidden' })
    expect(wrongRole).toMatchObject({ statusCode: 403, statusMessage: 'Forbidden' })
  })

  it.each(['owner', 'admin', 'member', 'admin,member'])('accepts the role "%s" when no role is required', async (role) => {
    findMember.mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role })
    const { requireOrganizationRole } = await loadOrganizationAccess()

    await expect(requireOrganizationRole(event, 'org-a')).resolves.toMatchObject({ member: { role } })
  })

  it.each(['owner,admin', 'admin, owner'])('lets a member holding the role list "%s" through an owner-only route', async (role) => {
    findMember.mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role })
    const { requireOrganizationRole } = await loadOrganizationAccess()

    await expect(requireOrganizationRole(event, 'org-a', ['owner'])).resolves.toMatchObject({ member: { role } })
  })

  it.each(['admin,member', 'Owner', 'Owner,admin'])('refuses a member holding "%s" on an owner-only route with 403', async (role) => {
    findMember.mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role })
    const { requireOrganizationRole } = await loadOrganizationAccess()

    await expect(requireOrganizationRole(event, 'org-a', ['owner']))
      .rejects
      .toMatchObject({ statusCode: 403, statusMessage: 'Forbidden' })
  })

  it('lets a member holding the role list "admin,member" through a route open to every role', async () => {
    findMember.mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role: 'admin,member' })
    const { requireOrganizationRole } = await loadOrganizationAccess()

    await expect(requireOrganizationRole(event, 'org-a', ['owner', 'admin', 'member']))
      .resolves
      .toMatchObject({ member: { role: 'admin,member' } })
  })

  it('refuses a non-member with 403 when no role is required', async () => {
    findMember.mockResolvedValue(undefined)
    const { requireOrganizationRole } = await loadOrganizationAccess()

    await expect(requireOrganizationRole(event, 'org-a'))
      .rejects
      .toMatchObject({ statusCode: 403, statusMessage: 'Forbidden' })
  })

  it('looks the session up once per request when the route already required it', async () => {
    const { requireAuthSession, requireOrganizationRole } = await loadOrganizationAccess()

    await requireAuthSession(event)
    await requireOrganizationRole(event, 'org-a', ['owner'])

    expect(getAuthSession).toHaveBeenCalledTimes(1)
  })

  it('returns the session and the membership when the role is allowed', async () => {
    findMember.mockResolvedValue({ userId: 'u1', organizationId: 'org-a', role: 'admin' })
    const { requireOrganizationRole } = await loadOrganizationAccess()

    const result = await requireOrganizationRole(event, 'org-a', ['owner', 'admin'])

    expect(result.session).toEqual({ user: { id: 'u1' } })
    expect(result.member).toMatchObject({ organizationId: 'org-a', role: 'admin' })
  })
})
