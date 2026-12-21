// SPDX-License-Identifier: MIT
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { PLAN_TIERS, registeredPlanNames } from '~~/shared/utils/plans'
import { buildPublicPlans } from '~~/shared/utils/publicPlans'
import PricingPage from '~/pages/pricing/index.vue'

// The pricing page CTA starts a Stripe checkout through better-auth. The plan
// it sends must be one the Stripe plugin registers (derived from PLAN_TIERS,
// see server/utils/stripe.ts), and the prices it shows must be PLAN_TIERS'.

const { upgrade, toastAdd, navigate, authState } = vi.hoisted(() => ({
  upgrade: vi.fn(),
  navigate: vi.fn(),
  toastAdd: vi.fn(),
  authState: { loggedIn: true, organization: { subscriptions: [] as unknown[], userOwnsMultipleOrgs: false } }
}))

mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
  te: () => false,
  locale: ref('en')
}))
mockNuxtImport('useToast', () => () => ({ add: toastAdd }))
mockNuxtImport('navigateTo', () => navigate)
mockNuxtImport('useAuth', () => () => ({
  loggedIn: ref(authState.loggedIn),
  session: ref({ activeOrganizationId: null }),
  subscription: { upgrade },
  payment: 'stripe',
  useActiveOrganization: () => ref({ data: { id: 'org-1', ...authState.organization } })
}))

const endpoint = { fail: false }
registerEndpoint('/api/public/plans', () => {
  if (endpoint.fail)
    throw new Error('plans unavailable')
  return buildPublicPlans()
})

const usd = (amount: number) => new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' }).format(amount)

async function mountPage() {
  return mountSuspended(PricingPage)
}

async function selectYearly(wrapper: Awaited<ReturnType<typeof mountPage>>) {
  const tab = wrapper.findAll('[data-testid="pricing-interval"] button[role="tab"]').find(b => b.text() === 'pricing.yearly')
  expect(tab).toBeDefined()
  await tab!.trigger('mousedown', { button: 0 })
  await tab!.trigger('click')
  await nextTick()
}

function card(wrapper: Awaited<ReturnType<typeof mountPage>>, key: string) {
  return wrapper.find(`[data-testid="plan-${key}"]`)
}

async function clickCta(wrapper: Awaited<ReturnType<typeof mountPage>>, key = 'pro') {
  const cta = card(wrapper, key).findAll('button').at(-1)
  expect(cta).toBeDefined()
  await cta!.trigger('click')
  await vi.waitFor(() => expect(upgrade).toHaveBeenCalled())
  return upgrade.mock.calls.at(-1)![0].plan as string
}

describe('pricing page', () => {
  beforeEach(() => {
    upgrade.mockReset()
    upgrade.mockResolvedValue({ data: { url: 'https://checkout' }, error: null })
    toastAdd.mockReset()
    navigate.mockReset()
    endpoint.fail = false
    // useFetch keeps the last response under its key between mounts
    clearNuxtData()
    authState.loggedIn = true
    authState.organization = { subscriptions: [], userOwnsMultipleOrgs: false }
  })

  it('shows one card per PLAN_TIERS tier after the free plan, with its name', async () => {
    const wrapper = await mountPage()

    expect(card(wrapper, 'free').exists()).toBe(true)
    for (const tier of Object.values(PLAN_TIERS))
      expect(card(wrapper, tier.key).text()).toContain(tier.name)
    expect(wrapper.findAll('[data-testid^="plan-"]')).toHaveLength(Object.keys(PLAN_TIERS).length + 1)
  })

  it('shows the PLAN_TIERS prices for both intervals', async () => {
    const wrapper = await mountPage()
    for (const tier of Object.values(PLAN_TIERS))
      expect(card(wrapper, tier.key).text()).toContain(usd(tier.monthly.price))

    await selectYearly(wrapper)
    for (const tier of Object.values(PLAN_TIERS)) {
      expect(card(wrapper, tier.key).text()).toContain(usd(tier.yearly.price))
      expect(card(wrapper, tier.key).text()).toContain(usd(tier.yearly.seatPrice))
    }
  })

  it('still shows every plan when the plans request fails', async () => {
    endpoint.fail = true
    const wrapper = await mountPage()

    for (const tier of Object.values(PLAN_TIERS))
      expect(card(wrapper, tier.key).text()).toContain(usd(tier.monthly.price))
  })

  it('sends a registered plan name for the monthly checkout', async () => {
    const wrapper = await mountPage()
    const plan = await clickCta(wrapper)

    expect(registeredPlanNames()).toContain(plan)
    expect(plan).toBe(PLAN_TIERS.pro.monthly.id)
  })

  it('sends a registered plan name for the yearly checkout', async () => {
    const wrapper = await mountPage()
    await selectYearly(wrapper)
    const plan = await clickCta(wrapper)

    expect(registeredPlanNames()).toContain(plan)
    expect(plan).toBe(PLAN_TIERS.pro.yearly.id)
  })

  it('checks out every paid tier with its own plan', async () => {
    const wrapper = await mountPage()
    const plan = await clickCta(wrapper, 'business')

    expect(plan).toBe(PLAN_TIERS.business.monthly.id)
  })

  it('sends the trial-less plan once the organization used its trial', async () => {
    authState.organization = { subscriptions: [], userOwnsMultipleOrgs: true }
    const wrapper = await mountPage()
    const plan = await clickCta(wrapper)

    expect(registeredPlanNames()).toContain(plan)
    expect(plan).not.toBe(PLAN_TIERS.pro.monthly.id)
  })

  it('sends a guest to sign in instead of the checkout', async () => {
    authState.loggedIn = false
    const wrapper = await mountPage()
    await card(wrapper, 'pro').findAll('button').at(-1)!.trigger('click')

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/signin?redirect=/pricing'))
    expect(upgrade).not.toHaveBeenCalled()
  })

  it('tells the user when the checkout cannot start', async () => {
    upgrade.mockResolvedValue({ data: null, error: { status: 400, message: 'Plan not found' } })
    const wrapper = await mountPage()
    await clickCta(wrapper)

    await vi.waitFor(() => expect(toastAdd).toHaveBeenCalled())
    expect(toastAdd.mock.calls[0]![0]).toMatchObject({ title: 'pricing.checkoutError', color: 'error' })
  })
})
