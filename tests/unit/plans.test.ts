// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  canAccess,
  canAccessFeature,
  FREE_FEATURES,
  FREE_LIMITS,
  getPlanLimits,
  getSeatLimit,
  PAID_TIERS,
  PLAN_FEATURES,
  planFeatureMessageKey
} from '~~/shared/utils/plans'

// i18nParity.test.ts checks that the other locales have the same keys as en.
const messages: { en: { plans: { features: Record<string, string> } } } = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../app/i18n/global.json'), 'utf8')
)

describe('plan limits', () => {
  it('lets a free organization have one seat, without API access or branding removal', () => {
    expect(FREE_LIMITS).toEqual({ seats: 1, removeBranding: false, apiAccess: false })
    expect(getPlanLimits(null)).toEqual(FREE_LIMITS)
  })

  it('gives every paid tier uncapped seats', () => {
    for (const tier of PAID_TIERS)
      expect(tier.limits.seats).toBeNull()
  })

  it.each([
    ['free', 'apiAccess', false],
    ['pro', 'apiAccess', false],
    ['business', 'apiAccess', true],
    ['free', 'removeBranding', false],
    ['pro', 'removeBranding', true]
  ] as const)('%s plan: %s is %s', (plan, feature, expected) => {
    expect(canAccess(plan, feature)).toBe(expected)
  })

  it('reads the seat cap of a plan id: one on free, none on a paid plan', () => {
    expect(getSeatLimit(null)).toBe(1)
    expect(getSeatLimit('pro-monthly-v1')).toBeNull()
  })

  it('reads the limits of a plan id, trial-less variant included', () => {
    expect(canAccessFeature('business-yearly-v1-no-trial', 'apiAccess')).toBe(true)
    expect(canAccessFeature('pro-monthly-v1', 'apiAccess')).toBe(false)
  })
})

describe('plan feature lines', () => {
  it('have an English label for every feature id, and no other', () => {
    expect(Object.keys(messages.en.plans.features).sort()).toEqual([...PLAN_FEATURES].sort())
    expect(planFeatureMessageKey('apiAccess')).toBe('plans.features.apiAccess')
  })

  it('list on the free tier only ids the catalogue declares', () => {
    expect(PLAN_FEATURES).toEqual(expect.arrayContaining([...FREE_FEATURES]))
  })
})
