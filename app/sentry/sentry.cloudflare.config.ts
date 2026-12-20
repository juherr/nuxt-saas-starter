// SPDX-License-Identifier: MIT
// Cloudflare Worker side of the optional Sentry error tracking
// (docs/SENTRY.md). The Worker has no process environment: the options come
// from its variables (`vars` of wrangler.jsonc or the dashboard).
import { sentryInitOptions } from '~~/shared/utils/sentry'

function workerVar(env: unknown, name: string): string | undefined {
  if (typeof env !== 'object' || env === null || !(name in env))
    return undefined
  const value: unknown = Reflect.get(env, name)
  return typeof value === 'string' ? value : undefined
}

export default (env: unknown) => sentryInitOptions({
  dsn: workerVar(env, 'NUXT_PUBLIC_SENTRY_DSN'),
  environment: workerVar(env, 'NUXT_PUBLIC_SENTRY_ENVIRONMENT'),
  release: workerVar(env, 'NUXT_PUBLIC_SENTRY_RELEASE') || workerVar(env, 'NUXT_PUBLIC_APP_VERSION') || process.env.SENTRY_BUILD_RELEASE
})
