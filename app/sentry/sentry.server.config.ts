// SPDX-License-Identifier: MIT
// Node server side of the optional Sentry error tracking (docs/SENTRY.md).
// Bundled into the server build, it runs before the runtime config exists:
// it reads the same variables from the environment of the server.
import * as Sentry from '@sentry/nuxt'
import { sentryInitOptions, sentrySettingsFrom } from '~~/shared/sentry'

Sentry.init(sentryInitOptions(sentrySettingsFrom(name => process.env[name], process.env.SENTRY_BUILD_RELEASE)))
