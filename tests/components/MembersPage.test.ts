// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import messages from '~/pages/[slug]/members.i18n.json'
import MembersPage from '~/pages/[slug]/members.vue'

// better-auth stores a member holding several roles as one comma-separated
// value (`admin,member`). The role menu must show every role the member
// holds and edit that list, never overwrite it with the single role picked.

interface RoleMenuItem {
  label: string
  type: string
  checked: boolean
  disabled?: boolean
  onUpdateChecked: (checked: boolean) => void
}

const { updateMemberRole, removeMember, cancelInvitation, fetchSession, toastAdd, copy, memberState } = vi.hoisted(() => ({
  copy: vi.fn(async () => {}),
  updateMemberRole: vi.fn(),
  removeMember: vi.fn(),
  cancelInvitation: vi.fn(),
  fetchSession: vi.fn(),
  toastAdd: vi.fn(),
  memberState: {
    role: 'admin,member',
    viewerRole: 'owner',
    invitations: [] as { id: string, email: string, role: string, status: string }[]
  }
}))

type Locale = keyof typeof messages

const i18nState = vi.hoisted(() => ({ locale: 'en' as string }))

// Resolves a key against the page's own translations, so a hard-coded label
// or a missing key shows up as a raw string.
function translate(key: string, params: Record<string, unknown> = {}) {
  let node: unknown = messages[i18nState.locale as Locale]
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node))
      return key
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string'
    ? node.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''))
    : key
}

vi.mock('@vueuse/core', async importOriginal => ({
  ...await importOriginal<typeof import('@vueuse/core')>(),
  useClipboard: () => ({ copy })
}))

mockNuxtImport('useI18n', () => () => ({ t: translate }))
mockNuxtImport('useToast', () => () => ({ add: toastAdd }))
mockNuxtImport('useAuth', () => () => ({
  organization: { updateMemberRole, removeMember, cancelInvitation },
  session: ref({ activeOrganizationId: 'org-1' }),
  user: ref({ id: 'user-1' }),
  fetchSession,
  refreshActiveOrg: async () => {},
  useActiveOrganization: () => ref({
    data: {
      id: 'org-1',
      name: 'Acme',
      invitations: memberState.invitations,
      members: [
        { id: 'member-1', userId: 'user-1', role: memberState.viewerRole, user: { name: 'Olivia', email: 'olivia@example.com' } },
        { id: 'member-2', userId: 'user-2', role: memberState.role, user: { name: 'Adam', email: 'adam@example.com' } }
      ]
    }
  })
}))

async function mountRoleMenu() {
  const wrapper = await mountSuspended(MembersPage, {
    global: { stubs: { MembersInviteForm: true } }
  })
  const menu = wrapper.findAllComponents({ name: 'UDropdownMenu' })
    .find(m => (m.props('items') as { type?: string }[]).some(item => item.type === 'checkbox'))
  if (!menu)
    throw new Error('role menu not rendered')
  const items = menu.props('items') as RoleMenuItem[]
  const item = (label: string) => {
    const found = items.find(i => i.label === label)
    if (!found)
      throw new Error(`no ${label} item`)
    return found
  }
  return { menu, item }
}

describe('members page role menu', () => {
  beforeEach(() => {
    i18nState.locale = 'en'
    memberState.viewerRole = 'owner'
    updateMemberRole.mockReset()
    updateMemberRole.mockResolvedValue({ error: null })
  })

  it('checks every role of a member holding several roles', async () => {
    memberState.role = 'admin,member'
    const { menu, item } = await mountRoleMenu()

    expect(item('Admin').checked).toBe(true)
    expect(item('Member').checked).toBe(true)
    expect(menu.text()).toContain('Admin, Member')
  })

  it('removes only the unchecked role from the list', async () => {
    memberState.role = 'admin,member'
    const { item } = await mountRoleMenu()

    item('Member').onUpdateChecked(false)

    expect(updateMemberRole).toHaveBeenCalledWith({
      organizationId: 'org-1',
      memberId: 'member-2',
      role: ['admin']
    })
  })

  it('adds a checked role to the list', async () => {
    memberState.role = 'admin'
    const { item } = await mountRoleMenu()

    item('Member').onUpdateChecked(true)

    expect(updateMemberRole).toHaveBeenCalledWith({
      organizationId: 'org-1',
      memberId: 'member-2',
      role: ['admin', 'member']
    })
  })

  it('refuses to uncheck the last role', async () => {
    memberState.role = 'member'
    const { item } = await mountRoleMenu()

    expect(item('Member').disabled).toBe(true)
    item('Member').onUpdateChecked(false)

    expect(updateMemberRole).not.toHaveBeenCalled()
  })
})

describe('members page role badge', () => {
  async function badgeTexts() {
    const wrapper = await mountSuspended(MembersPage, {
      global: { stubs: { MembersInviteForm: true } }
    })
    return wrapper.findAllComponents({ name: 'UBadge' }).map(b => b.text())
  }

  beforeEach(() => {
    i18nState.locale = 'en'
    memberState.viewerRole = 'owner'
  })

  it('joins the role labels of a member seen by a read-only viewer', async () => {
    memberState.viewerRole = 'member'
    memberState.role = 'admin,member'

    expect(await badgeTexts()).toContain('Admin, Member')
  })

  it('joins the role labels of an owner row seen by a manager', async () => {
    memberState.role = 'owner,admin'

    expect(await badgeTexts()).toContain('Owner, Admin')
  })

  it('shows the role labels and the page in the viewer\'s language', async () => {
    i18nState.locale = 'fr'
    memberState.viewerRole = 'member'
    memberState.role = 'admin,member'
    const wrapper = await mountSuspended(MembersPage, {
      global: { stubs: { MembersInviteForm: true } }
    })

    expect(wrapper.findAllComponents({ name: 'UBadge' }).map(b => b.text())).toContain('Administrateur, Membre')
    expect(wrapper.text()).toContain('Membres de l’équipe')
    expect(wrapper.text()).toContain('2 membres')
    expect(wrapper.text()).not.toContain('members.')
  })
})

describe('members page actions', () => {
  const toastTitles = () => toastAdd.mock.calls.map(([toast]) => (toast as { title: string }).title)

  async function mountPage() {
    return mountSuspended(MembersPage, {
      global: { stubs: { MembersInviteForm: true } }
    })
  }

  function button(wrapper: Awaited<ReturnType<typeof mountPage>>, label: string) {
    const found = wrapper.findAllComponents({ name: 'UButton' }).find(b => b.attributes('aria-label') === label)
    if (!found)
      throw new Error(`no ${label} button`)
    return found
  }

  beforeEach(() => {
    i18nState.locale = 'fr'
    memberState.viewerRole = 'owner'
    memberState.role = 'member'
    memberState.invitations = [{ id: 'inv-1', email: 'zoe@example.com', role: 'admin', status: 'pending' }]
    toastAdd.mockReset()
    fetchSession.mockReset()
    fetchSession.mockResolvedValue(undefined)
    removeMember.mockReset()
    cancelInvitation.mockReset()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    memberState.invitations = []
  })

  it('shows a pending invitation with its translated role', async () => {
    const wrapper = await mountPage()

    expect(wrapper.text()).toContain('Invitations en attente')
    expect(wrapper.text()).toContain('Rôle : Administrateur')
  })

  it('copies an invitation link and says so', async () => {
    const wrapper = await mountPage()

    await button(wrapper, 'Copier le lien d’invitation').trigger('click')
    await flushPromises()

    expect(copy).toHaveBeenCalledWith(expect.stringContaining('inv-1'))
    expect(toastTitles()).toEqual([messages.fr.members.toast.linkCopied])
  })

  it('keeps the invitation and the member when the confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))
    const wrapper = await mountPage()

    await button(wrapper, 'Révoquer l’invitation').trigger('click')
    await flushPromises()

    expect(cancelInvitation).not.toHaveBeenCalled()
    expect(toastAdd).not.toHaveBeenCalled()
  })

  it('keeps the member when the removal is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))
    const wrapper = await mountPage()
    const remove = wrapper.findAllComponents({ name: 'UDropdownMenu' })
      .flatMap(m => (m.props('items') as { label?: string, onSelect?: () => void }[][]).flat())
      .find(item => item.label === messages.fr.members.removeFromTeam)

    remove?.onSelect?.()
    await flushPromises()

    expect(confirm).toHaveBeenCalledWith(messages.fr.members.confirm.remove)
    expect(removeMember).not.toHaveBeenCalled()
  })

  it('shows a role it does not know as stored', async () => {
    memberState.viewerRole = 'member'
    memberState.role = 'billing'
    const wrapper = await mountPage()

    expect(wrapper.findAllComponents({ name: 'UBadge' }).map(b => b.text())).toContain('billing')
  })

  it('translates the refresh toasts', async () => {
    const wrapper = await mountPage()

    await button(wrapper, 'Actualiser').trigger('click')
    await flushPromises()
    fetchSession.mockRejectedValueOnce(new Error('offline'))
    await button(wrapper, 'Actualiser').trigger('click')
    await flushPromises()

    expect(toastTitles()).toEqual([messages.fr.members.toast.refreshed, messages.fr.members.toast.refreshError])
  })

  it('translates the revoke confirmation and toasts', async () => {
    cancelInvitation.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'gone' } })
    const wrapper = await mountPage()

    await button(wrapper, 'Révoquer l’invitation').trigger('click')
    await flushPromises()
    await button(wrapper, 'Révoquer l’invitation').trigger('click')
    await flushPromises()

    expect(confirm).toHaveBeenCalledWith(messages.fr.members.confirm.revoke)
    expect(toastTitles()).toEqual([messages.fr.members.toast.invitationRevoked, messages.fr.members.toast.revokeError])
  })

  it('translates the remove confirmation and toasts', async () => {
    removeMember.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'denied' } })
    const wrapper = await mountPage()
    const menu = wrapper.findAllComponents({ name: 'UDropdownMenu' })
      .find(m => (m.props('items') as { label?: string }[][]).flat().some(item => item.label === messages.fr.members.removeFromTeam))
    const remove = (menu?.props('items') as { label?: string, onSelect?: () => void }[][]).flat().find(item => item.label === messages.fr.members.removeFromTeam)

    remove?.onSelect?.()
    await flushPromises()
    remove?.onSelect?.()
    await flushPromises()

    expect(confirm).toHaveBeenCalledWith(messages.fr.members.confirm.remove)
    expect(toastTitles()).toEqual([messages.fr.members.toast.memberRemoved, messages.fr.members.toast.removeError])
  })
})
