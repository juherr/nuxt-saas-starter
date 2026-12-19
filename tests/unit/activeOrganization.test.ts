// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest'
import { activeOrganizationIdOf } from '~~/shared/utils/activeOrganization'

describe('the active organization id of a session', () => {
  it('reads the id the organization plugin set', () => {
    expect(activeOrganizationIdOf({ userId: 'u1', activeOrganizationId: 'org-1' })).toBe('org-1')
  })

  it.each([
    ['a session without the field', { userId: 'u1' }],
    ['a null id', { activeOrganizationId: null }],
    ['an empty id', { activeOrganizationId: '' }],
    ['a non-string id', { activeOrganizationId: 42 }],
    ['no session', null],
    ['a non-object', 'org-1']
  ])('answers null for %s', (_label, session) => {
    expect(activeOrganizationIdOf(session)).toBeNull()
  })
})
