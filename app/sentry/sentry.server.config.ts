// SPDX-License-Identifier: MIT
// Node server side of the optional Sentry error tracking (docs/SENTRY.md).
// Bundled into the server build, it runs before the runtime config exists:
// it reads the same variables from the environment of the server.
import * as Sentry from '@sentry/nuxt'
import { sentryInitOptions } from '~~/shared/utils/sentry'

Sentry.init(sentryInitOptions({
  dsn: process.env.NUXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NUXT_PUBLIC_SENTRY_ENVIRONMENT,
  release: process.env.NUXT_PUBLIC_SENTRY_RELEASE || process.env.NUXT_PUBLIC_APP_VERSION || process.env.SENTRY_BUILD_RELEASE
}))
