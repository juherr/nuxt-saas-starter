<!-- SPDX-License-Identifier: MIT -->
<!-- Adapted from nuxt-ui-templates/saas@0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff (MIT) -->
<i18n src="./index.json"></i18n>

<script setup lang="ts">
definePageMeta({
  auth: false
})

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { loggedIn } = useAuth()

const title = `${t('global.appName')}: ${t('home.slogan')}`
const desc = t('home.slogan')

useSeoMeta({
  title,
  description: desc,
  // Facebook
  ogTitle: title,
  ogDescription: desc,
  // twitter
  twitterTitle: title,
  twitterDescription: desc
})
defineOgImage('Saas', {
  headline: t('global.appName'),
  title: `${t('home.hero.titleLead')} ${t('home.hero.titleHighlight')}`,
  description: t('home.hero.description'),
  locale: locale.value
})

const repo = useRuntimeConfig().public.appRepo

const primaryLink = computed(() => loggedIn.value
  ? { label: t('global.nav.dashboard'), to: localePath('/dashboard') }
  : { label: t('home.getStarted'), to: localePath('/signin') })

const links = computed(() => [
  { ...primaryLink.value, size: 'xl' as const, trailingIcon: 'i-lucide-arrow-right' },
  { label: t('home.viewOnGithub'), to: repo, target: '_blank', size: 'xl' as const, color: 'neutral' as const, variant: 'subtle' as const, icon: 'i-simple-icons-github' }
])

const sections = [
  {
    key: 'billing',
    image: { src: '/screenshots/seat-preview.webp', width: 1614, height: 1334 },
    features: [
      { key: 'seats', icon: 'i-lucide-users' },
      { key: 'proration', icon: 'i-lucide-calculator' },
      { key: 'dunning', icon: 'i-lucide-receipt' }
    ]
  },
  {
    key: 'operate',
    reverse: true,
    image: { src: '/screenshots/impersonate.webp', width: 3028, height: 1310 },
    features: [
      { key: 'impersonation', icon: 'i-lucide-user-cog' },
      { key: 'audit', icon: 'i-lucide-scroll-text' },
      { key: 'deploy', icon: 'i-lucide-cloud' }
    ]
  }
].map(section => ({
  ...section,
  title: t(`home.sections.${section.key}.title`),
  description: t(`home.sections.${section.key}.description`),
  alt: t(`home.sections.${section.key}.alt`),
  features: section.features.map(feature => ({
    icon: feature.icon,
    title: t(`home.sections.${section.key}.features.${feature.key}.title`),
    description: t(`home.sections.${section.key}.features.${feature.key}.description`)
  }))
}))

const featureIcons = {
  billing: 'i-lucide-credit-card',
  emails: 'i-lucide-mail',
  teams: 'i-lucide-users',
  auth: 'i-lucide-shield-check',
  admin: 'i-lucide-user-cog',
  ssr: 'i-lucide-zap',
  stack: 'i-lucide-layers'
}

const features = Object.entries(featureIcons).map(([key, icon]) => ({
  icon,
  title: t(`home.features.items.${key}.title`),
  description: t(`home.features.items.${key}.description`)
}))

const screenshots = [
  {
    label: t('home.screenshots.dashboard'),
    key: 'dashboard',
    src: '/screenshots/dashboard.webp',
    width: 3038,
    height: 1222
  },
  {
    label: t('home.screenshots.users'),
    key: 'users',
    src: '/screenshots/users.webp',
    width: 3024,
    height: 1576
  },
  {
    label: t('home.screenshots.subscription'),
    key: 'subscription',
    src: '/screenshots/subscription.webp',
    width: 2268,
    height: 1058
  },
  {
    label: t('home.screenshots.pricing'),
    key: 'pricing',
    src: '/screenshots/pricing.webp',
    width: 2154,
    height: 1356
  },
  {
    label: t('home.screenshots.signin'),
    key: 'signin',
    src: '/screenshots/signin.webp',
    width: 1656,
    height: 1366
  }
]
const activeScreenshot = ref('0')
</script>

<template>
  <div>
    <UPageHero
      :headline="t('global.appName')"
      :description="t('home.hero.description')"
      :links="links"
    >
      <template #top>
        <HeroBackground />
      </template>

      <template #title>
        {{ t('home.hero.titleLead') }}
        <span class="text-primary">{{ t('home.hero.titleHighlight') }}</span>
      </template>

      <!--
        Panels stay mounted and images load eagerly with their size declared:
        a panel mounted on first open showed an empty box until its image arrived.
      -->
      <UTabs
        :items="screenshots"
        :unmount-on-hide="false"
        class="w-full hidden sm:block"
      >
        <template #content="{ item }">
          <div class="rounded-lg overflow-hidden ring ring-default shadow-lg">
            <img
              :src="item.src"
              :alt="item.label"
              :width="item.width"
              :height="item.height"
              class="w-full h-auto"
            >
          </div>
        </template>
      </UTabs>
      <UAccordion
        v-model="activeScreenshot"
        :items="screenshots"
        :unmount-on-hide="false"
        class="w-full block sm:hidden"
        data-testid="screenshots-accordion"
      >
        <template #content="{ item }">
          <div class="rounded-lg overflow-hidden ring ring-default shadow-lg">
            <img
              :src="item.src"
              :alt="item.label"
              :width="item.width"
              :height="item.height"
              class="w-full h-auto"
            >
          </div>
        </template>
      </UAccordion>
    </UPageHero>

    <UPageSection
      v-for="section in sections"
      :key="section.key"
      :title="section.title"
      :description="section.description"
      orientation="horizontal"
      :reverse="section.reverse"
      :features="section.features"
    >
      <img
        :src="section.image.src"
        :alt="section.alt"
        :width="section.image.width"
        :height="section.image.height"
        loading="lazy"
        class="w-full h-auto rounded-lg ring ring-default shadow-lg"
      >
    </UPageSection>

    <UPageSection
      id="features"
      :title="t('home.features.title')"
      :description="t('home.features.description')"
    >
      <UPageGrid>
        <UPageCard
          v-for="feature in features"
          :key="feature.title"
          v-bind="feature"
          spotlight
        />
      </UPageGrid>
    </UPageSection>

    <USeparator />

    <UPageCTA
      :title="t('home.cta.title')"
      :description="t('home.cta.description')"
      :links="links"
      variant="naked"
    />
  </div>
</template>
