<!-- SPDX-License-Identifier: MIT -->
<!-- Adapted from nuxt-ui-templates/saas@0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff (MIT) -->
<i18n src="./i18n.json"></i18n>

<script setup lang="ts">
import type { FooterColumn } from '@nuxt/ui'

const { t } = useI18n()
const localePath = useLocalePath()
const runtimeConfig = useRuntimeConfig()
const repo = runtimeConfig.public.appRepo

const columns = computed<FooterColumn[]>(() => [{
  label: t('footer.product'),
  children: [
    { label: t('global.nav.features'), to: localePath('/#features') },
    { label: t('global.nav.pricing'), to: localePath('/pricing') },
    { label: t('global.nav.dashboard'), to: localePath('/dashboard') }
  ]
}, {
  label: t('footer.resources'),
  children: [
    { label: t('global.nav.docs'), to: repo, target: '_blank' },
    { label: t('footer.changelog'), to: `${repo}/blob/main/CHANGELOG.md`, target: '_blank' },
    { label: t('footer.releases'), to: `${repo}/releases`, target: '_blank' },
    { label: t('footer.issues'), to: `${repo}/issues`, target: '_blank' }
  ]
}])
</script>

<template>
  <UFooter
    class="border-t border-default"
    :ui="{ top: 'border-b border-default' }"
  >
    <template #top>
      <UContainer>
        <UFooterColumns :columns="columns" />
      </UContainer>
    </template>

    <template #left>
      <div class="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Logo class="size-4 text-primary" />
        <span>{{ t('global.appName') }} • © {{ new Date().getFullYear() }}</span>
        <AppVersion />
      </div>
    </template>

    <template #right>
      <UButton
        :to="repo"
        target="_blank"
        icon="i-simple-icons-github"
        aria-label="GitHub"
        color="neutral"
        variant="ghost"
      />
    </template>
  </UFooter>
</template>
