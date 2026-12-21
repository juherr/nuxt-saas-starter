<!-- SPDX-License-Identifier: MIT -->
<script lang="ts" setup>
import AppFooter from './components/AppFooter.vue'
import AppHeader from './components/AppHeader.vue'

const i18nHead = useLocaleHead()
useHead(() => ({
  link: [...(i18nHead.value.link || [])]
}))
</script>

<template>
  <div class="min-h-screen flex flex-col relative">
    <AppHeader />
    <UMain class="flex flex-1 flex-col items-center w-full">
      <slot />
    </UMain>
    <AppFooter />
  </div>
</template>
