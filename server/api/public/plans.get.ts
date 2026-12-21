// SPDX-License-Identifier: MIT
import { buildPublicPlans } from '~~/shared/utils/publicPlans'

/**
 * Public API endpoint for fetching plan information
 * No authentication required - for marketing site
 *
 * GET /api/public/plans
 */
export default defineEventHandler(async (event) => {
  // Set cache headers for CDN/browser caching (1 hour)
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    'Content-Type': 'application/json'
  })

  return buildPublicPlans()
})
