# Plans Architecture

This document explains how subscription plans are structured and how to change them.

## Overview

Plans live in `shared/utils/plans.ts`: tiers, Stripe prices, feature lines, limits and the helpers
that read them. The app, the API and the Stripe plugin all import from there.

The tiers shipped with the starter are neutral examples. Replace the names, prices, Stripe price
IDs, features and limits with your product's.

## Current Plan Tiers

| Tier | Internal Key | Display Name | Monthly | Yearly |
|------|-------------|--------------|---------|--------|
| Free | `free` | Free | - | - |
| Pro | `pro` | Pro | $29.99/mo + $10/seat | $299.99/yr + $79.99/seat |
| Pro+ | `business` | Pro+ | $79.99/mo + $15/seat | $799.99/yr + $120/seat |

`LEGACY_PLAN_PRICING` is empty: no plan is grandfathered yet.

## Database: Subscription `plan` Field

The `subscription.plan` column stores the **plan ID**:

| Plan ID | Tier |
|---------|------|
| `pro-monthly-v1` | Pro monthly |
| `pro-yearly-v1` | Pro yearly |
| `business-monthly-v1` | Pro+ monthly |
| `business-yearly-v1` | Pro+ yearly |

Each plan is also registered with a `-no-trial` suffix (`noTrialPlanName`), used once an account
has had its trial (2nd+ organization): `pro-monthly-v1-no-trial`. `normalizePlanId()` strips the
suffix for lookups.

## Structure

```ts
export interface FeatureLimits {
  seats: number | null // null = no cap, each extra seat is billed
  removeBranding: boolean
  apiAccess: boolean
}

export interface PlanTier {
  key: PlanKey // 'pro' | 'business'
  name: string // display name
  order: number // higher = more premium
  monthly: PlanVariant // { id, priceId, price, seatPrice }
  yearly: PlanVariant
  trialDays: number
  features: PlanFeature[] // feature lines shown in the UI
  limits: FeatureLimits // what the plan allows
}
```

The free tier is not purchasable, so it is not in `PLAN_TIERS`: its limits are `FREE_LIMITS` and its
feature lines `FREE_FEATURES`.

### Feature lines

`features` holds feature ids (`PlanFeature`), not English text. Each id has a label in every locale
of `app/i18n/global.json`, under `plans.features.<id>`; `planFeatureMessageKey(id)` returns that key.
The billing page, the tier selector, the upgrade modal and `GET /api/public/plans` all use the same
ids, so a label is written once per locale.

To add a feature line: add its id to `PlanFeature` and `PLAN_FEATURES`, add
`plans.features.<id>` to the four locales of `global.json`, then list it in a tier's `features`.
`tests/unit/plans.test.ts` fails if a label is missing.

### Limits

| Limit | Free | Pro | Pro+ | Enforced by the starter |
|-------|------|-----|------|-------------------------|
| `seats` | 1 | no cap (billed per seat) | no cap (billed per seat) | Yes, when Stripe is configured: `server/utils/seatLimit.ts` (below) |
| `removeBranding` | ✗ | ✓ | ✓ | No: a flag for your app |
| `apiAccess` | ✗ | ✗ | ✓ | No: a flag for your app |

## Adding a New Plan Tier

1. **Create the Stripe prices.** In the Stripe Dashboard, create a product with a monthly and a yearly
   recurring price, and copy their `price_…` IDs.
2. **Add the tier to `PLAN_TIERS`** and its key to `PlanKey`:

   ```ts
   business: {
     key: 'business',
     name: 'Business',
     order: 2,
     monthly: { id: 'business-monthly-v1', priceId: 'price_YOUR_MONTHLY_ID', price: 79.99, seatPrice: 15.00 },
     yearly: { id: 'business-yearly-v1', priceId: 'price_YOUR_YEARLY_ID', price: 799.99, seatPrice: 120.00 },
     trialDays: 14,
     features: ['everythingInPro', 'apiAccess', 'prioritySupport'],
     limits: { seats: null, removeBranding: true, apiAccess: true }
   }
   ```

3. **Nothing to register by hand.** The Stripe plugin's `plans` (`server/utils/stripe.ts`) is built
   from `PAID_TIERS`: each tier's monthly and yearly IDs, with and without trial
   (`registeredPlanNames`).
4. **UI.** `UpgradeModal.vue`, `TierSelector.vue` and `billing.vue` iterate over the tiers. For
   tier-specific UI, use `getPlanTier('business')`.

## Helper Functions

### Feature Gating

```ts
import { canAccess, canAccessFeature, getPlanKeyFromId, getSeatLimit } from '~~/shared/utils/plans'

// By tier key
const hasApi = canAccess(getPlanKeyFromId(subscription.plan), 'apiAccess')

// By plan ID, with legacy overrides
const hasApiForPlan = canAccessFeature(subscription.plan, 'apiAccess')
// Seats are a quantity, not a flag: null = no cap
const seatCap = getSeatLimit(subscription.plan)
```

### Seat cap

With Stripe configured, `server/utils/seatLimit.ts` gives the better-auth organization plugin its
`invitationLimit` and the `beforeAddMember` and `beforeAcceptInvitation` hooks, so a direct API call
meets the same cap as the invite form:

- The cap is `FREE_LIMITS.seats` for an organization without an `active`, `trialing` or `past_due`
  subscription (`past_due` keeps the seats while Stripe retries the payment), else the
  subscription's purchased `seats` (at least 1). `null` means no cap.
- `membershipLimit` keeps the plugin default (100 members): as a function, it would make
  better-auth list at most 100 members.
- `POST /api/auth/organization/invite-member` is refused with `INVITATION_LIMIT_REACHED` (403) once
  members plus pending invitations fill the seats; resending a pending invitation is not counted.
- Accepting an invitation or adding a member is refused with `ORGANIZATION_MEMBERSHIP_LIMIT_REACHED`
  (403) once the members fill the seats.

`POST /api/stripe/update-seats` and `preview-seat-change` refuse (400) a downgrade below members plus
unexpired pending invitations (`assertSeatDowngradeAllowed`), so an organization is never billed for
fewer seats than it uses. Raising the seats is never refused.

Without Stripe no seat can be bought, so the plugin's defaults (100 members, 100 pending
invitations) apply.

### Plan Lookups

| Function | Purpose |
|----------|---------|
| `normalizePlanId(planId)` | Strips the `-no-trial` suffix |
| `getPlanKeyFromId(planId)` | Tier key of a plan ID (legacy plans first) |
| `getTierVariant(tierKey, interval)` | Monthly or yearly variant of a tier |
| `getTierForInterval(tierKey, interval)` | Full plan config for a tier and interval |
| `getPlanTier(key)` | Tier by key (`undefined` for `free`) |
| `findPlanById(planId)` / `getPlanVariantById(planId)` | `{ tier, variant, interval }` of a plan ID |
| `findPlanByPriceId(priceId)` / `getPlanByStripePriceId(priceId)` | Same, from a Stripe price ID |
| `getPlanPricing(planId)` | Price and seat price (legacy first, then current) |
| `isLegacyPlan(planId)` | Whether a plan ID is grandfathered |
| `getPlanLimits(planId)` | Limits of a plan ID, with legacy overrides |
| `getSeatLimit(planId)` | Seat cap of a plan ID (`null` = no cap) |
| `canAccess(planKey, flag)` / `canAccessFeature(planId, flag)` | `removeBranding` or `apiAccess` of a tier / plan ID |
| `isAtLeastTier(userPlan, requiredTier)` | Compares tier `order` |
| `resolveUpgradePlanName(tierKey, interval, hasUsedTrial)` | Plan name for `subscription.upgrade` |
| `PAID_TIERS` / `ALL_PLAN_KEYS` | Paid tiers sorted by `order` / every tier key |

## Legacy Plan Support (Price Versioning)

When you change pricing, existing subscribers keep their old price (grandfathering).

1. **Plan IDs carry a version**: `pro-monthly-v1`, `pro-monthly-v2`.
2. **`LEGACY_PLAN_PRICING`** keeps the old pricing for display.
3. **`getPlanPricing(planId)`** reads legacy pricing first, then the current tier.
4. **Stripe bills** each subscriber at the price they subscribed at.

### Example: Raising Pro from $29.99 to $39.99

```ts
// 1. Keep the current v1 pricing
export const LEGACY_PLAN_PRICING: Record<string, LegacyPlanPricing> = {
  'pro-monthly-v1': { price: 29.99, seatPrice: 10.00, tierKey: 'pro', interval: 'month' },
  'pro-yearly-v1': { price: 299.99, seatPrice: 79.99, tierKey: 'pro', interval: 'year' }
}

// 2. Create the v2 prices in Stripe, then 3. point PLAN_TIERS.pro at them
pro: {
  monthly: { id: 'pro-monthly-v2', priceId: 'price_NEW_MONTHLY', price: 39.99, seatPrice: 12.00 },
  yearly: { id: 'pro-yearly-v2', priceId: 'price_NEW_YEARLY', price: 399.99, seatPrice: 99.99 }
  // ...
}
```

Existing `pro-monthly-v1` subscribers still see $29.99/mo; new subscribers get `pro-monthly-v2`.

### Legacy Plan Limits

A legacy plan can override some limits of its tier:

```ts
'pro-monthly-v1': { price: 29.99, seatPrice: 10.00, tierKey: 'pro', interval: 'month', limits: { apiAccess: true } }
```

`getPlanLimits('pro-monthly-v1')` then returns the Pro limits with `apiAccess: true`.

## Enforcing Feature Limits

`removeBranding` and `apiAccess` are not checked anywhere in the starter. A pattern for your routes:

```ts
import { canAccessFeature } from '~~/shared/utils/plans'

if (!canAccessFeature(subscription?.plan, 'apiAccess')) {
  throw createError({ statusCode: 403, message: 'API access requires the Pro+ plan' })
}
```

## Files That Use Plans

| File | Usage |
|------|-------|
| `shared/utils/plans.ts` | Plan definitions and helpers |
| `server/utils/stripe.ts` | Stripe plugin plans, built from `PAID_TIERS` |
| `server/api/public/plans.get.ts` | Public plan catalogue (feature ids, limits, prices) |
| `server/api/stripe/change-plan.post.ts` | Interval switching |
| `server/api/stripe/preview-seat-change.post.ts` | Seat change pricing |
| `server/api/stripe/preview-tier-change.post.ts` | Tier change pricing |
| `server/api/stripe/update-seats.post.ts` | Seat updates |
| `server/utils/stripeEmails.ts` | Plan names and prices in emails |
| `app/components/billing/UpgradeModal.vue` | Upgrade UI |
| `app/components/billing/TierSelector.vue` | Tier change UI |
| `app/pages/[slug]/billing.vue` | Billing page |
| `app/components/members/InviteForm.vue` | Seat pricing |

## Discounts & Coupons

The starter does not support coupons or discounts: prices are shown in full, and `discounts: []` is
passed to Stripe's preview API so prorations are computed without them.
