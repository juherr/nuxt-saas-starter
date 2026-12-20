<!-- SPDX-License-Identifier: MIT -->
<i18n src="./members.i18n.json"></i18n>

<script setup lang="ts">
/**
 * Members Page
 * Uses extracted components for maintainability:
 * - MembersInviteForm: Invite form with seat/upgrade logic
 */
import { useClipboard } from '@vueuse/core'
import { buildInvitationUrl } from '~~/shared/utils/invitationUrl'
import { isAdminOrOwner, isOwner, parseRoles, toggleOrgRole } from '~~/shared/utils/permissions'

definePageMeta({
  layout: 'dashboard'
})

const { organization, useActiveOrganization, session, user, fetchSession, refreshActiveOrg } = useAuth()
const activeOrg = useActiveOrganization()
const toast = useToast()
const { t } = useI18n()
const { copy } = useClipboard()

const loading = ref(false)

// Get subscription data from activeOrg
const subscriptionData = computed(() => {
  const subs = (activeOrg.value?.data as any)?.subscriptions
  if (!subs || !Array.isArray(subs))
    return null
  return subs.find((s: any) => s.status === 'active' || s.status === 'trialing' || s.status === 'past_due')
})

// Check if current user is admin or owner
const currentUserRole = computed(() => {
  if (!activeOrg.value?.data?.members || !user.value?.id)
    return null
  const member = activeOrg.value.data.members.find((m: any) => m.userId === user.value?.id)
  return member?.role || null
})

const canManageMembers = computed(() => {
  return isAdminOrOwner(currentUserRole.value)
})

const isPro = computed(() => {
  return subscriptionData.value !== null && subscriptionData.value !== undefined
})

// Check if we need to set an active org on mount
onMounted(async () => {
  if (!session.value?.activeOrganizationId) {
    const { data } = await organization.list()
    const first = data?.[0]
    if (first) {
      await organization.setActive({ organizationId: first.id })
      await fetchSession()
    } else {
      navigateTo('/onboarding')
    }
  }
})

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function getInviteLink(invitationId: string) {
  return import.meta.client
    ? buildInvitationUrl(window.location.origin, invitationId)
    : ''
}

async function copyLink(invitationId: string) {
  const link = getInviteLink(invitationId)
  if (link) {
    await copy(link)
    toast.add({ title: t('members.toast.linkCopied'), color: 'success' })
  }
}

async function refreshPage() {
  loading.value = true
  try {
    await fetchSession()
    await refreshActiveOrg()
    toast.add({ title: t('members.toast.refreshed'), color: 'success' })
  } catch {
    toast.add({ title: t('members.toast.refreshError'), color: 'error' })
  } finally {
    loading.value = false
  }
}

// ─────────────────────────────────────────────
// Member Management
// ─────────────────────────────────────────────
async function updateMemberRole(memberId: string, newRoles: string[]) {
  if (!activeOrg.value?.data?.id)
    return
  // A member keeps at least one role: the last one cannot be unchecked.
  if (newRoles.length === 0)
    return
  loading.value = true

  try {
    const { error } = await organization.updateMemberRole({
      organizationId: activeOrg.value.data.id,
      memberId,
      role: newRoles
    })

    if (error)
      throw error

    toast.add({ title: t('members.toast.roleUpdated'), color: 'success' })
    await fetchSession()
    await refreshActiveOrg()
  } catch (e: any) {
    toast.add({
      title: t('members.toast.roleUpdateError'),
      description: e.message,
      color: 'error'
    })
  } finally {
    loading.value = false
  }
}

async function removeMember(memberId: string) {
  if (!activeOrg.value?.data?.id)
    return
  // eslint-disable-next-line no-alert
  if (!confirm(t('members.confirm.remove')))
    return

  loading.value = true
  try {
    const { error } = await organization.removeMember({
      organizationId: activeOrg.value.data.id,
      memberIdOrEmail: memberId
    })

    if (error)
      throw error

    toast.add({ title: t('members.toast.memberRemoved'), color: 'success' })
    await fetchSession()
    await refreshActiveOrg()
  } catch (e: any) {
    toast.add({
      title: t('members.toast.removeError'),
      description: e.message,
      color: 'error'
    })
  } finally {
    loading.value = false
  }
}

async function revokeInvitation(invitationId: string) {
  if (!activeOrg.value?.data?.id)
    return
  // eslint-disable-next-line no-alert
  if (!confirm(t('members.confirm.revoke')))
    return

  loading.value = true
  try {
    const { error } = await organization.cancelInvitation({ invitationId })

    if (error)
      throw error

    toast.add({ title: t('members.toast.invitationRevoked'), color: 'success' })
    await fetchSession()
    await refreshActiveOrg()
  } catch (e: any) {
    toast.add({
      title: t('members.toast.revokeError'),
      description: e.message,
      color: 'error'
    })
  } finally {
    loading.value = false
  }
}

const roles = ['member', 'admin', 'owner'] as const
type Role = typeof roles[number]

function isRole(value: string): value is Role {
  return (roles as readonly string[]).includes(value)
}

function roleLabel(value: string) {
  return isRole(value) ? t(`members.roles.${value}`) : value
}

// A member may hold several roles, stored as one comma-separated value.
function roleMenuItems(member: { id: string, role: string }) {
  const held = parseRoles(member.role)
  return roles.filter(role => role !== 'owner').map((role) => {
    const checked = held.includes(role)
    return {
      label: roleLabel(role),
      type: 'checkbox' as const,
      checked,
      disabled: checked && held.length === 1,
      onUpdateChecked: (next: boolean) => updateMemberRole(member.id, toggleOrgRole(held, role, next))
    }
  })
}

function roleLabels(role: string) {
  return parseRoles(role).map(roleLabel).join(', ')
}
</script>

<template>
  <div class="max-w-4xl mx-auto py-8 px-4">
    <div class="flex justify-between items-center mb-8">
      <h1 class="text-3xl font-semibold">
        {{ t('members.title') }}
      </h1>
      <UButton
        :aria-label="t('members.refresh')"
        icon="i-lucide-refresh-cw"
        variant="ghost"
        color="neutral"
        :loading="loading"
        @click="refreshPage"
      />
    </div>

    <div v-if="activeOrg?.data">
      <UCard>
        <template #header>
          <div class="flex justify-between items-center">
            <h3 class="text-lg font-semibold">
              {{ t('members.membersOf', { name: activeOrg.data.name }) }}
            </h3>
            <UBadge color="neutral">
              {{ t(activeOrg.data.members.length === 1 ? 'members.countOne' : 'members.countOther', { count: activeOrg.data.members.length }) }}
            </UBadge>
          </div>
        </template>

        <!-- Invite Form Component -->
        <MembersInviteForm
          :can-manage="canManageMembers"
          :is-pro="isPro"
          @refresh="refreshPage"
        />

        <!-- Members List -->
        <div class="space-y-3">
          <div
            v-for="member in activeOrg.data.members"
            :key="member.id"
            class="flex items-center justify-between p-3 border border-gray-200 dark:border-gray-700 rounded-lg"
          >
            <div class="flex items-center gap-3">
              <UAvatar
                :src="member.user.image"
                :alt="member.user.name"
                size="sm"
              />
              <div>
                <div class="font-medium">
                  {{ member.user.name }}
                </div>
                <div class="text-xs text-muted-foreground">
                  {{ member.user.email }}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <!-- Role Badge -->
              <UBadge
                v-if="!canManageMembers || isOwner(member.role)"
                :color="isOwner(member.role) ? 'primary' : 'neutral'"
              >
                {{ roleLabels(member.role) }}
              </UBadge>

              <!-- Role Dropdown -->
              <UDropdownMenu
                v-else
                :items="roleMenuItems(member)"
                arrow
              >
                <UButton
                  :label="roleLabels(member.role)"
                  variant="outline"
                  size="xs"
                  icon="i-lucide-chevron-down"
                  trailing
                  class="cursor-pointer"
                />
              </UDropdownMenu>

              <!-- Actions -->
              <UDropdownMenu
                v-if="canManageMembers && !isOwner(member.role)"
                :items="[[{
                  label: t('members.removeFromTeam'),
                  icon: 'i-lucide-user-minus',
                  class: 'text-red-600 cursor-pointer',
                  onSelect: () => removeMember(member.id)
                }]]"
              >
                <UButton
                  :aria-label="t('members.memberActions')"
                  icon="i-lucide-more-horizontal"
                  variant="ghost"
                  size="xs"
                  color="neutral"
                  class="cursor-pointer"
                />
              </UDropdownMenu>
            </div>
          </div>
        </div>
      </UCard>

      <!-- Invitations List -->
      <UCard
        v-if="activeOrg.data.invitations.some((i: any) => i.status === 'pending')"
        class="mt-6"
      >
        <template #header>
          <h3 class="text-lg font-semibold">
            {{ t('members.pendingInvitations') }}
          </h3>
        </template>
        <div class="space-y-4">
          <div
            v-for="invitation in activeOrg.data.invitations.filter((i: any) => i.status === 'pending')"
            :key="invitation.id"
            class="flex items-center justify-between"
          >
            <div class="flex items-center gap-3">
              <div class="bg-primary/10 p-2 rounded-full">
                <UIcon
                  name="i-lucide-mail"
                  class="w-4 h-4 text-primary"
                />
              </div>
              <div>
                <div class="font-medium">
                  {{ invitation.email }}
                </div>
                <div class="text-xs text-muted-foreground">
                  {{ t('members.invitationRole', { role: roleLabels(invitation.role) }) }}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <UButton
                :aria-label="t('members.copyLink')"
                icon="i-lucide-copy"
                variant="ghost"
                size="xs"
                color="neutral"
                class="cursor-pointer"
                @click="copyLink(invitation.id)"
              />
              <UButton
                v-if="canManageMembers"
                :aria-label="t('members.revoke')"
                icon="i-lucide-x"
                variant="ghost"
                size="xs"
                color="error"
                class="cursor-pointer"
                @click="revokeInvitation(invitation.id)"
              />
            </div>
          </div>
        </div>
      </UCard>
    </div>
  </div>
</template>
