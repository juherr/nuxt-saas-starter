// SPDX-License-Identifier: MIT
// Cloudflare Worker side of the optional Sentry error tracking
// (docs/SENTRY.md). The Worker has no process environment: the options come
// from its variables (`vars` of wrangler.jsonc or the dashboard).
import { sentryInitOptions, sentrySettingsFrom } from '~~/shared/sentry'

export default (env: unknown) => sentryInitOptions(sentrySettingsFrom((name) => {
  const value: unknown = typeof env === 'object' && env !== null ? Reflect.get(env, name) : undefined
  return typeof value === 'string' ? value : undefined
}, process.env.SENTRY_BUILD_RELEASE))
