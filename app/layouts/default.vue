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
  <div>
    <AppHeader />
    <UMain class="flex flex-col *:flex-1">
      <slot />
    </UMain>
    <AppFooter />
  </div>
</template>
