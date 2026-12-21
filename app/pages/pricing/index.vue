<!-- SPDX-License-Identifier: MIT -->
<!-- Layout adapted from nuxt-ui-templates/saas@0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff (MIT) -->
<i18n src="./i18n.json"></i18n>

<script setup lang="ts">
import type { PricingPlanProps } from '@nuxt/ui'
import type { PlanKey } from '~~/shared/utils/plans'
import { planFeatureMessageKey, resolveUpgradePlanName } from '~~/shared/utils/plans'
import { buildPublicPlans } from '~~/shared/utils/publicPlans'

definePageMeta({
  auth: false
})

const { t, te, locale } = useI18n()
const { loggedIn, session, subscription, payment } = useAuth()
const localePath = useLocalePath()
const runtimeConfig = useRuntimeConfig()
const { hasUsedTrial } = usePaymentStatus()
const toast = useToast()

useSeoMeta({
  title: t('pricing.title'),
  description: t('pricing.subtitle'),
  ogTitle: t('pricing.title'),
  ogDescription: t('pricing.subtitle')
})
defineOgImage('Saas', {
  headline: t('global.appName'),
  title: t('pricing.title'),
  description: t('pricing.subtitle'),
  locale: locale.value
})

// Prices and plan names come only from PLAN_TIERS, through the public API.
// If the request fails, the page falls back to the same shared builder, so
// the plans and their checkout buttons still show.
const { data } = await useFetch('/api/public/plans', { default: buildPublicPlans })

const interval = ref<'month' | 'year'>('month')
const intervals = computed(() => [
  { label: t('pricing.monthly'), value: 'month' },
  { label: t('pricing.yearly'), value: 'year' }
])

function formatPrice(amount: number) {
  return new Intl.NumberFormat(locale.value, {
    style: 'currency',
    currency: data.value.meta.currency
  }).format(amount)
}

function optional(key: string, params?: Record<string, unknown>) {
  return te(key) ? t(key, params ?? {}) : undefined
}

async function checkout(tierKey: Exclude<PlanKey, 'free'>) {
  if (!loggedIn.value) {
    await navigateTo(localePath('/signin?redirect=/pricing'))
    return
  }
  if (payment !== 'stripe')
    return
  const request = {
    plan: resolveUpgradePlanName(tierKey, interval.value, hasUsedTrial.value),
    successUrl: localePath('/'),
    cancelUrl: localePath('/pricing')
  }
  // Bill the session's active organization, as the base did through
  // getCheckoutSessionParams; without one, keep a user subscription.
  // The organization client plugin adds this field; the session type lacks it.
  const organizationId = (session.value as { activeOrganizationId?: string | null } | null)?.activeOrganizationId
  // better-fetch resolves a failed request as `{ error }` instead of throwing.
  try {
    const { error } = await subscription.upgrade(organizationId
      ? buildOrganizationUpgrade({ ...request, organizationId })
      : request)
    if (error)
      toast.add({ title: t('pricing.checkoutError'), color: 'error' })
  } catch {
    toast.add({ title: t('pricing.checkoutError'), color: 'error' })
  }
}

const plans = computed<(PricingPlanProps & { key: string })[]>(() => {
  const free: PricingPlanProps & { key: string } = {
    key: 'free',
    title: t('pricing.free.name'),
    description: optional('pricing.plans.free.description'),
    price: t('pricing.free.price'),
    billingCycle: t('pricing.free.period'),
    features: data.value.freeTier.features.map(feature => t(planFeatureMessageKey(feature))),
    button: {
      label: t('pricing.cta.free'),
      color: 'neutral',
      variant: 'subtle',
      to: localePath(loggedIn.value ? '/dashboard' : '/signup')
    }
  }
  const paid = data.value.plans.map((plan) => {
    const pricing = interval.value === 'year' ? plan.pricing.yearly : plan.pricing.monthly
    const trial = plan.trialDays > 0 && !hasUsedTrial.value
    const popular = plan.order === 1
    return {
      key: plan.key,
      title: plan.name,
      description: optional(`pricing.plans.${plan.key}.description`),
      badge: interval.value === 'year' && plan.pricing.yearly.savingsPercent > 0
        ? t('pricing.savePercent', { percent: plan.pricing.yearly.savingsPercent })
        : popular ? t('pricing.popular') : undefined,
      price: formatPrice(pricing.price),
      billingCycle: interval.value === 'year' ? t('pricing.perYear') : t('pricing.perMonth'),
      tagline: pricing.seatPrice > 0
        ? t('pricing.seatPrice', { price: formatPrice(pricing.seatPrice), seats: data.value.meta.includedSeats })
        : undefined,
      features: plan.features.map(feature => t(planFeatureMessageKey(feature))),
      terms: trial ? t('pricing.trial', { days: plan.trialDays }) : undefined,
      highlight: popular,
      button: {
        label: trial ? t('pricing.cta.trial', { plan: plan.name }) : t('pricing.cta.subscribe', { plan: plan.name }),
        color: popular ? 'primary' as const : 'neutral' as const,
        onClick: () => checkout(plan.key as Exclude<PlanKey, 'free'>)
      }
    }
  })
  return [free, ...paid]
})

const faq = computed(() => ['trial', 'seats', 'switch', 'cancel', 'security'].map(key => ({
  label: t(`pricing.faq.items.${key}.question`),
  content: t(`pricing.faq.items.${key}.answer`)
})))
</script>

<template>
  <div>
    <UPageHero
      :title="t('pricing.title')"
      :description="t('pricing.subtitle')"
    >
      <template #links>
        <UTabs
          v-model="interval"
          :items="intervals"
          :content="false"
          color="neutral"
          size="xs"
          class="w-56"
          :ui="{
            list: 'ring ring-accented rounded-full',
            indicator: 'rounded-full',
            trigger: 'w-1/2'
          }"
          data-testid="pricing-interval"
        />
      </template>
    </UPageHero>

    <UContainer>
      <UPricingPlans scale>
        <UPricingPlan
          v-for="{ key, ...plan } in plans"
          :key="key"
          v-bind="plan"
          :data-testid="`plan-${key}`"
        />
      </UPricingPlans>
    </UContainer>

    <UPageSection
      :title="t('pricing.enterprise.title')"
      :description="t('pricing.enterprise.description')"
      :links="[{ label: t('pricing.cta.enterprise'), to: `mailto:${runtimeConfig.public.appContactEmail}`, color: 'neutral', variant: 'outline', trailingIcon: 'i-lucide-mail' }]"
    />

    <UPageSection
      :title="t('pricing.faq.title')"
      :description="t('pricing.faq.description')"
    >
      <UAccordion
        :items="faq"
        :unmount-on-hide="false"
        :default-value="['0']"
        type="multiple"
        class="max-w-4xl mx-auto"
        :ui="{
          trigger: 'text-base text-highlighted',
          body: 'text-base text-muted'
        }"
      />
    </UPageSection>
  </div>
</template>
