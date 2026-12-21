<!-- SPDX-License-Identifier: MIT -->
<!-- Adapted from nuxt-ui-templates/saas@0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff (MIT) -->
<i18n src="./i18n.json"></i18n>

<script setup lang="ts">
import type { DropdownMenuItem, NavigationMenuItem } from '@nuxt/ui'
import { isSystemAdmin } from '~~/shared/utils/permissions'

const { t } = useI18n()
const localePath = useLocalePath()
const runtimeConfig = useRuntimeConfig()
const { loggedIn, user, signOut } = useAuth()

const items = computed<NavigationMenuItem[]>(() => [
  { label: t('global.nav.features'), to: localePath('/#features'), exactHash: true },
  { label: t('global.nav.pricing'), to: localePath('/pricing') },
  { label: t('global.nav.docs'), to: runtimeConfig.public.appRepo, target: '_blank' }
])

const userItems = computed<DropdownMenuItem[]>(() => [
  ...(isSystemAdmin(user.value?.role)
    ? [{ label: t('global.nav.admin'), icon: 'i-lucide-shield', to: localePath('/admin') }]
    : []),
  { label: t('global.auth.signOut'), icon: 'i-lucide-log-out', onSelect: () => signOut() }
])
</script>

<template>
  <UHeader :ui="{ root: 'z-50' }">
    <template #left>
      <NuxtLink
        :to="localePath('/')"
        class="flex items-center gap-2 font-bold text-xl focus-visible:outline-3 outline-primary/25 rounded-md p-1 -ms-1"
      >
        <Logo class="size-6 shrink-0 text-primary" />
        <span>{{ t('global.appName') }}</span>
      </NuxtLink>
    </template>

    <UNavigationMenu
      :items="items"
      variant="link"
    />

    <template #right>
      <LocaleToggler />
      <ClientOnly>
        <ColorModeToggler />
      </ClientOnly>

      <template v-if="loggedIn">
        <UDropdownMenu :items="userItems">
          <UButton
            color="neutral"
            variant="ghost"
            :aria-label="t('header.account')"
            data-testid="header-account"
          >
            <UAvatar
              :src="user?.image || undefined"
              :alt="user?.name"
              size="xs"
            />
            <span class="hidden lg:inline">{{ user?.name }}</span>
          </UButton>
        </UDropdownMenu>
        <UButton
          :label="t('global.nav.dashboard')"
          color="neutral"
          trailing-icon="i-lucide-arrow-right"
          :to="localePath('/dashboard')"
          class="hidden lg:inline-flex"
          data-testid="header-dashboard"
        />
      </template>
      <template v-else>
        <UButton
          icon="i-lucide-log-in"
          color="neutral"
          variant="ghost"
          :to="localePath('/signin')"
          :aria-label="t('global.auth.signIn')"
          class="lg:hidden"
        />
        <UButton
          :label="t('global.auth.signIn')"
          color="neutral"
          variant="outline"
          :to="localePath('/signin')"
          class="hidden lg:inline-flex"
          data-testid="header-signin"
        />
        <UButton
          :label="t('global.auth.signUp')"
          color="neutral"
          trailing-icon="i-lucide-arrow-right"
          :to="localePath('/signup')"
          class="hidden lg:inline-flex"
          data-testid="header-signup"
        />
      </template>
    </template>

    <template #body>
      <UNavigationMenu
        :items="items"
        orientation="vertical"
        class="-mx-2.5"
      />

      <USeparator class="my-6" />

      <UButton
        v-if="loggedIn"
        :label="t('global.nav.dashboard')"
        color="neutral"
        :to="localePath('/dashboard')"
        block
      />
      <template v-else>
        <UButton
          :label="t('global.auth.signIn')"
          color="neutral"
          variant="subtle"
          :to="localePath('/signin')"
          block
          class="mb-3"
        />
        <UButton
          :label="t('global.auth.signUp')"
          color="neutral"
          :to="localePath('/signup')"
          block
        />
      </template>
    </template>
  </UHeader>
</template>
