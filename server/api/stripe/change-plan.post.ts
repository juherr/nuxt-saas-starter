// SPDX-License-Identifier: MIT
import { eq } from 'drizzle-orm'
import { subscription as subscriptionTable } from '~~/server/db/schema'
import { findOrganization, selectActiveSubscription } from '~~/server/utils/billing'
import { useDB } from '~~/server/utils/db'
import { requireAuthSession, requireOrganizationRole } from '~~/server/utils/organizationAccess'
import { createStripeClient } from '~~/server/utils/stripe'
import { sendSubscriptionUpdatedEmail } from '~~/server/utils/stripeEmails'
import { requireSubscriptionItem } from '~~/server/utils/stripeSubscriptionItem'
import { getStripeSubscriptionPeriodEndSeconds } from '~~/server/utils/stripeSubscriptionPeriod'
import { getPlanKeyFromId, getTierForInterval, PLAN_TIERS } from '~~/shared/utils/plans'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)

  const body = (await readBody(event)) ?? {}
  const { organizationId, newInterval, newTierKey } = body

  if (!organizationId || !newInterval) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Missing required fields'
    })
  }

  const db = await useDB()

  // Verify ownership
  await requireOrganizationRole(event, organizationId, ['owner'])

  const org = await findOrganization(db, organizationId)

  if (!org || !org.stripeCustomerId) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Organization or Stripe Customer not found'
    })
  }

  const stripe = createStripeClient()

  const subscription = await selectActiveSubscription(stripe, db, org)

  // Get local subscription to determine current plan
  const localSub = await db.query.subscription.findFirst({
    where: eq(subscriptionTable.stripeSubscriptionId, subscription.id)
  })

  const currentItem = requireSubscriptionItem(subscription)
  const currentPriceId = currentItem.price.id

  // Get user's current tier (pro, business, etc.)
  const currentTierKey = getPlanKeyFromId(localSub?.plan)
  const currentInterval = localSub?.plan?.includes('year') ? 'year' : 'month'

  // Determine target tier: use newTierKey if provided, otherwise keep current tier
  const targetTierKey = (newTierKey && PLAN_TIERS[newTierKey as keyof typeof PLAN_TIERS])
    ? newTierKey
    : (currentTierKey === 'free' ? 'pro' : currentTierKey)

  const newPlan = getTierForInterval(targetTierKey as Exclude<typeof targetTierKey, 'free'>, newInterval)
  const newPriceId = newPlan.priceId

  if (currentPriceId === newPriceId) {
    return { success: true, message: 'Already on this plan' }
  }

  // Determine if this is an upgrade or downgrade
  const currentTier = PLAN_TIERS[currentTierKey as keyof typeof PLAN_TIERS]
  const targetTier = PLAN_TIERS[targetTierKey as keyof typeof PLAN_TIERS]

  const isUpgrade = !currentTier ||
    (targetTier && targetTier.order > currentTier.order) ||
    (targetTier?.order === currentTier?.order && newInterval === 'year' && currentInterval === 'month')

  // For downgrades, schedule at period end instead of immediate
  const isDowngrade = currentTier && targetTier && (
    targetTier.order < currentTier.order ||
    (targetTier.order === currentTier.order && newInterval === 'month' && currentInterval === 'year')
  )

  const quantity = currentItem.quantity

  // All plan tier downgrades are scheduled at period end (no credit)
  // This prevents revenue loss - users keep features until renewal
  if (isDowngrade) {
    console.log('[change-plan] Plan downgrade - scheduling at period end')

    try {
      // Create a subscription schedule from the existing subscription
      const schedule = await stripe.subscriptionSchedules.create({
        from_subscription: subscription.id
      })

      // Update the schedule to change plan at next phase (period end)
      // A schedule created from a subscription opens with its current phase.
      // Without one, the catch below answers the same 500 it answers today.
      const currentPhase = schedule.phases[0]
      if (!currentPhase) {
        throw createError({
          statusCode: 500,
          statusMessage: 'Subscription schedule has no current phase'
        })
      }
      await stripe.subscriptionSchedules.update(schedule.id, {
        phases: [
          {
            items: [{ price: currentPriceId, quantity }],
            start_date: currentPhase.start_date,
            end_date: currentPhase.end_date
          },
          {
            items: [{ price: newPriceId, quantity }],
            start_date: currentPhase.end_date
          }
        ],
        end_behavior: 'release' // Release back to regular subscription after schedule completes
      })

      const periodEnd = getStripeSubscriptionPeriodEndSeconds(subscription)
      return {
        success: true,
        message: 'Plan change scheduled',
        newPlan: newPlan.id,
        isUpgrade: false,
        isDowngrade: true,
        scheduledAt: periodEnd ? new Date(periodEnd * 1000).toISOString() : null
      }
    } catch (scheduleError) {
      console.error('[stripe/change-plan]', scheduleError)
      throw createError({
        statusCode: 500,
        statusMessage: 'Failed to schedule plan change'
      })
    }
  }

  // Build update params for upgrades only
  const updateParams: any = {
    items: [{
      id: currentItem.id,
      price: newPriceId,
      quantity
    }],
    // Upgrade: Immediate with proration
    proration_behavior: 'always_invoice',
    payment_behavior: 'error_if_incomplete'
  }
  console.log('[change-plan] Upgrade detected - applying with proration')

  if (subscription.status === 'trialing') {
    updateParams.trial_end = 'now'
  }

  let updatedSub: any
  try {
    updatedSub = await stripe.subscriptions.update(subscription.id, updateParams)
  } catch (stripeError: any) {
    console.error('[stripe/change-plan]', stripeError)

    // Check if it's a card/payment error
    if (stripeError.type === 'StripeCardError' || stripeError.code === 'card_declined') {
      throw createError({
        statusCode: 402,
        statusMessage: 'Your card was declined. Please update your payment method.'
      })
    }

    // Re-throw other errors
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to change plan'
    })
  }

  // Note: Plan downgrades are handled above with subscription schedules
  // No credit is given for plan downgrades - only seat downgrades get credit

  // Update local database immediately
  const updateData: any = {
    plan: newPlan.id
  }

  if (subscription.status === 'trialing' || updatedSub.status === 'active') {
    updateData.status = 'active'

    // If trial was ended (status changed from trialing to active), capture the trial_end timestamp
    if (subscription.status === 'trialing' && updatedSub.status === 'active' && updatedSub.trial_end) {
      updateData.trialEnd = new Date(updatedSub.trial_end * 1000)
      console.log('[change-plan] Trial ended at:', updateData.trialEnd)
    }
  }

  await db.update(subscriptionTable)
    .set(updateData)
    .where(eq(subscriptionTable.stripeSubscriptionId, subscription.id))

  // Send updated email for plan change
  if (updatedSub.status === 'active') {
    const previousInterval = localSub?.plan?.includes('year') ? 'yearly' : 'monthly'
    const newIntervalLabel = newInterval === 'month' ? 'monthly' : 'yearly'
    await sendSubscriptionUpdatedEmail(organizationId, updatedSub, undefined, undefined, previousInterval, newIntervalLabel)
  }

  const actionMessage = isDowngrade ? 'Plan downgraded' : 'Plan upgraded'
  return {
    success: true,
    message: actionMessage,
    newPlan: newPlan.id,
    isUpgrade,
    isDowngrade
  }
})
