// SPDX-License-Identifier: MIT
import { FREE_FEATURES, FREE_LIMITS, PLAN_TIERS } from './plans'

/**
 * The plans as GET /api/public/plans serves them to the marketing pages:
 * prices and features from PLAN_TIERS, without Stripe ids. `features` are
 * feature ids (`PlanFeature`); a client shows each as the i18n message
 * `plans.features.<id>` (app/i18n/global.json).
 */
export function buildPublicPlans() {
  const plans = Object.values(PLAN_TIERS).map(tier => ({
    key: tier.key,
    name: tier.name,
    order: tier.order,
    trialDays: tier.trialDays,
    features: tier.features,
    limits: tier.limits,
    pricing: {
      monthly: {
        price: tier.monthly.price,
        seatPrice: tier.monthly.seatPrice
      },
      yearly: {
        price: tier.yearly.price,
        seatPrice: tier.yearly.seatPrice,
        savingsPercent: Math.round((1 - (tier.yearly.price / (tier.monthly.price * 12))) * 100)
      }
    }
  }))

  plans.sort((a, b) => a.order - b.order)

  return {
    plans,
    freeTier: {
      name: 'Free',
      limits: FREE_LIMITS,
      features: FREE_FEATURES
    },
    meta: {
      currency: 'USD',
      currencySymbol: '$',
      defaultTrialDays: 14,
      includedSeats: 1 // Base plan includes 1 seat
    }
  }
}

export type PublicPlans = ReturnType<typeof buildPublicPlans>
