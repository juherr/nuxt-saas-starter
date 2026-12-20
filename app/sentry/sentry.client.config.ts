// SPDX-License-Identifier: MIT
// Browser side of the optional Sentry error tracking (docs/SENTRY.md). Only
// built when NUXT_PUBLIC_SENTRY_DSN is set at build time.
import * as Sentry from '@sentry/nuxt'
import { sentryInitOptions } from '~~/shared/utils/sentry'

const { sentry, appVersion } = useRuntimeConfig().public

Sentry.init(sentryInitOptions({
  dsn: sentry.dsn,
  environment: sentry.environment,
  release: sentry.release || appVersion
}))
