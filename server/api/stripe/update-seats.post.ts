// SPDX-License-Identifier: MIT
import { and, eq } from 'drizzle-orm'
import { subscription as subscriptionTable } from '~~/server/db/schema'
import { findOrganization, selectActiveSubscription } from '~~/server/utils/billing'
import { useDB } from '~~/server/utils/db'
import { requireAuthSession, requireOrganizationRole } from '~~/server/utils/organizationAccess'
import { countSeatsInUse } from '~~/server/utils/seatLimit'
import { createStripeClient } from '~~/server/utils/stripe'
import { sendSubscriptionUpdatedEmail } from '~~/server/utils/stripeEmails'
import { requireSubscriptionItem } from '~~/server/utils/stripeSubscriptionItem'
import { getStripeSubscriptionPeriodEnd } from '~~/server/utils/stripeSubscriptionPeriod'
import { getPlanKeyFromId, getTierForInterval } from '~~/shared/utils/plans'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)

  const body = (await readBody(event)) ?? {}
  const { organizationId, seats, endTrial, newInterval } = body

  console.log('[update-seats] Request:', { organizationId, seats, endTrial, newInterval })

  if (!organizationId || !seats) {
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

  // The billing page checks this too, but a direct call must not pay for
  // fewer seats than the members and pending invitations hold.
  const seatsInUse = await countSeatsInUse(organizationId)
  if (seats < seatsInUse) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Seats below the members and pending invitations',
      message: `You cannot reduce seats below your current members and pending invitations (${seatsInUse}). Remove members or revoke invitations first.`
    })
  }

  // Find active or trialing subscription
  const subscription = await selectActiveSubscription(stripe, db, org)

  // Determine new price ID if interval changes
  let newPriceId
  if (newInterval) {
    // Get user's current tier from local subscription
    const localSub = await db.query.subscription.findFirst({
      where: eq(subscriptionTable.stripeSubscriptionId, subscription.id)
    })
    const tierKey = getPlanKeyFromId(localSub?.plan)
    const effectiveTierKey = tierKey === 'free' ? 'pro' : tierKey
    newPriceId = getTierForInterval(effectiveTierKey, newInterval).priceId
  }

  const currentItem = requireSubscriptionItem(subscription)
  const subscriptionItemId = currentItem.id
  const currentSeats = currentItem.quantity || 1
  const isDowngrade = seats < currentSeats

  // Update subscription params
  // For downgrades: use 'none' - no proration, no credit (seats just reduce)
  // For upgrades: use 'always_invoice' - charge prorated amount immediately
  const updateParams: any = {
    items: [{
      id: subscriptionItemId,
      quantity: seats,
      ...(newPriceId ? { price: newPriceId } : {})
    }],
    proration_behavior: isDowngrade ? 'none' : 'always_invoice',
    ...(isDowngrade ? {} : { payment_behavior: 'error_if_incomplete' })
  }

  console.log('[update-seats] Updating seats:', {
    currentSeats,
    newSeats: seats,
    isDowngrade,
    proration: isDowngrade ? 'none' : 'always_invoice'
  })

  if (endTrial) {
    updateParams.trial_end = 'now'
  }

  let updatedSubscription: any
  try {
    updatedSubscription = await stripe.subscriptions.update(subscription.id, updateParams)
  } catch (stripeError: any) {
    console.error('[stripe/update-seats]', stripeError)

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
      statusMessage: 'Failed to update subscription'
    })
  }

  console.log('[update-seats] Stripe updated:', {
    id: updatedSubscription.id,
    status: updatedSubscription.status,
    newQuantity: updatedSubscription.items?.data?.[0]?.quantity
  })

  // Update local database immediately
  const periodEnd = getStripeSubscriptionPeriodEnd(updatedSubscription) ?? undefined

  const updateData: any = {
    seats: updatedSubscription.items?.data?.[0]?.quantity || seats,
    periodEnd: (periodEnd && !Number.isNaN(periodEnd.getTime())) ? periodEnd : undefined
  }

  if (endTrial || updatedSubscription.status === 'active') {
    console.log('[update-seats] Forcing Active Status in DB')
    updateData.status = 'active'

    // If trial was ended, capture the actual trial_end timestamp from Stripe
    if (endTrial && updatedSubscription.trial_end) {
      updateData.trialEnd = new Date(updatedSubscription.trial_end * 1000)
      console.log('[update-seats] Trial ended at:', updateData.trialEnd)
    }

    // Also update any other stale trialing subscriptions for this org to avoid UI confusion
    // (In case of duplicate DB records)
    const bulkUpdateData: any = { status: 'active' }
    if (endTrial && updatedSubscription.trial_end) {
      bulkUpdateData.trialEnd = new Date(updatedSubscription.trial_end * 1000)
    }

    await db.update(subscriptionTable)
      .set(bulkUpdateData)
      .where(and(
        eq(subscriptionTable.referenceId, organizationId),
        eq(subscriptionTable.status, 'trialing')
      ))
  }

  console.log('[update-seats] DB Update Data:', updateData)

  await db.update(subscriptionTable)
    .set(updateData)
    .where(eq(subscriptionTable.stripeSubscriptionId, subscription.id))

  // Send updated email for seat/plan changes
  if (updatedSubscription.status === 'active') {
    const previousSeats = currentItem.quantity
    const newSeats = updatedSubscription.items.data[0].quantity
    await sendSubscriptionUpdatedEmail(organizationId, updatedSubscription, previousSeats, newSeats)
  }

  return { success: true, seats: updatedSubscription.items.data[0].quantity }
})
