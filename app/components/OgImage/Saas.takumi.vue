<!-- SPDX-License-Identifier: MIT -->
<!-- Adapted from nuxt-ui-templates/saas@0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff (MIT) -->
<script setup lang="ts">
// Rendered at build time only (ogImage.zeroRuntime): one PNG per
// prerendered page, never on the server or on Workers.
defineOptions({
  inheritAttrs: false
})

const { locale } = defineProps<{
  headline?: string
  title?: string
  description?: string
  locale?: string
}>()

const site = useSiteConfig().url?.replace(/^https?:\/\//, '')

// Inter has no CJK glyphs: Japanese and Chinese titles put a Noto family
// first. nuxt-og-image reads these literal `fontFamily` values and downloads
// the families at build time (ogImage.fontSubsets in nuxt.config.ts).
const fontStyles = {
  'default': { fontFamily: 'Inter' },
  'ja': { fontFamily: 'Noto Sans JP, Inter' },
  'zh-CN': { fontFamily: 'Noto Sans SC, Inter' }
}
const fontStyle = locale === 'ja' || locale === 'zh-CN' ? fontStyles[locale] : fontStyles.default
</script>

<template>
  <div
    class="w-full h-full flex bg-neutral-950 relative overflow-hidden"
    data-theme="dark"
    :style="fontStyle"
  >
    <div class="absolute top-0 left-0 w-1.5 h-full bg-primary-400" />

    <div class="flex flex-col justify-between flex-1 px-20 py-16">
      <div />

      <div class="flex flex-col gap-5">
        <span
          v-if="headline"
          class="text-2xl font-medium text-primary-400"
        >
          {{ headline }}
        </span>

        <h1
          v-if="title"
          class="text-6xl font-bold text-highlighted"
        >
          {{ title }}
        </h1>

        <p
          v-if="description"
          class="text-3xl/11 text-muted"
          :style="{ lineClamp: 2, textOverflow: 'ellipsis' }"
        >
          {{ description }}
        </p>
      </div>

      <div class="flex items-center gap-4">
        <!-- The stacked-layers mark of app/components/Logo.vue -->
        <svg
          class="size-8 text-primary-400"
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="6"
            y="28"
            width="36"
            height="10"
            rx="3"
            fill="currentColor"
          />
          <rect
            x="10"
            y="17"
            width="28"
            height="10"
            rx="3"
            fill="currentColor"
            fill-opacity="0.75"
          />
          <rect
            x="14"
            y="6"
            width="20"
            height="10"
            rx="3"
            fill="currentColor"
            fill-opacity="0.45"
          />
        </svg>
        <div class="h-px flex-1 bg-neutral-800" />
        <span
          v-if="site"
          class="text-xl text-dimmed"
        >
          {{ site }}
        </span>
      </div>
    </div>
  </div>
</template>
