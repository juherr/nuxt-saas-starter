// SPDX-License-Identifier: MIT
// Options of the optional Sentry error tracking (docs/SENTRY.md), shared by
// the browser, Node and Cloudflare configs of app/sentry/. Kept out of
// shared/utils/ so its helpers are not auto-imported app-wide.
import type { Breadcrumb, ErrorEvent, EventHint, init } from '@sentry/nuxt'
import { cutUrlQuery, redactSecretPathSegments } from './utils/urlSecrets'

interface SentrySettings {
  dsn?: string
  environment?: string
  release?: string
}

type SentryDataCollection = NonNullable<NonNullable<Parameters<typeof init>[0]>['dataCollection']>

const FILTERED = '[Filtered]'

/**
 * Nothing about the user or the request leaves the app: no IP or user, no
 * cookies, headers, bodies or query strings (reset tokens, OAuth codes and
 * invitation links travel there), no database queries or local variables.
 */
export const SENTRY_DATA_COLLECTION: SentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false
}

// A path segment this long is an id or a token (invitation, verification,
// file key): it would tie the event to one user or organization.
const TOKEN_SEGMENT = /^[\w-]{20,}$/
// `name=value` of a query string written inside a message, such as the URL
// of a failed fetch.
const QUERY_PARAM = /([?&][^=\s&#"'`]+)=[^&\s#"'`]*/g

/**
 * Drops the query string and fragment of a URL, redacts the secret routes of
 * the access log (shared/utils/urlSecrets.ts) and masks token-like segments.
 */
export function scrubSentryUrl(url: string): string {
  return redactSecretPathSegments(cutUrlQuery(url))
    .split('/')
    .map(segment => TOKEN_SEGMENT.test(segment) ? FILTERED : segment)
    .join('/')
}

// A URL or a path written inside a message, up to a space or a quote.
const URL_IN_TEXT = /(?:[a-z][a-z\d+.-]*:\/\/|\/)[^\s"'`]*/gi

/**
 * Scrubs the URLs and paths written inside a free text, such as an error
 * message, like scrubSentryUrl, and masks any query value left.
 */
export function scrubSentryText(text: string): string {
  return text.replace(URL_IN_TEXT, scrubSentryUrl).replace(QUERY_PARAM, `$1=${FILTERED}`)
}

/** Scrubs the `path` and `url` strings of each context, such as the `nuxt` context of server errors. */
function scrubContexts(contexts: NonNullable<ErrorEvent['contexts']>): ErrorEvent['contexts'] {
  return Object.fromEntries(Object.entries(contexts).map(([name, context]) => {
    if (!context)
      return [name, context]
    const scrubbed = { ...context }
    for (const key of ['path', 'url']) {
      const value = scrubbed[key]
      if (typeof value === 'string')
        scrubbed[key] = scrubSentryUrl(value)
    }
    return [name, scrubbed]
  }))
}

const URL_DATA_KEYS = ['url', 'from', 'to'] as const

/**
 * `beforeBreadcrumb`, which every breadcrumb goes through: drops console
 * output, which may print anything, and the query strings of the rest.
 */
export function scrubSentryBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === 'console')
    return null
  const scrubbed = { ...breadcrumb }
  if (scrubbed.message !== undefined)
    scrubbed.message = scrubSentryText(scrubbed.message)
  if (scrubbed.data) {
    const data = { ...scrubbed.data }
    for (const key of URL_DATA_KEYS) {
      const value = data[key]
      if (typeof value === 'string')
        data[key] = scrubSentryUrl(value)
    }
    scrubbed.data = data
  }
  return scrubbed
}

/**
 * Last filter before an error leaves the app, behind SENTRY_DATA_COLLECTION:
 * removes the user and the request data an integration may still have set,
 * and scrubs the URLs of the request, the transaction, the contexts and the
 * messages. The breadcrumbs were
 * already scrubbed one by one.
 */
export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, ...scrubbed }: ErrorEvent = event
  if (event.request) {
    const { cookies: _cookies, headers: _headers, data: _data, query_string: _query, env: _env, ...request } = event.request
    scrubbed.request = request.url === undefined ? request : { ...request, url: scrubSentryUrl(request.url) }
  }
  if (event.transaction)
    scrubbed.transaction = scrubSentryUrl(event.transaction)
  if (event.message)
    scrubbed.message = scrubSentryText(event.message)
  if (event.contexts)
    scrubbed.contexts = scrubContexts(event.contexts)
  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map(value => value.value === undefined ? value : { ...value, value: scrubSentryText(value.value) })
    }
  }
  return scrubbed
}

/**
 * Whether the server middleware wrapper of Sentry reported an expected HTTP
 * answer (a redirect, a 401, a 403, a 404), such as the 401 of the admin
 * guard. The Nitro error hook of Sentry skips those, the wrapper does not.
 */
function isMiddlewareHttpAnswer(event: ErrorEvent, error: unknown): boolean {
  if (!event.exception?.values?.some(value => value.mechanism?.type === 'auto.middleware.nuxt'))
    return false
  if (typeof error !== 'object' || error === null)
    return false
  const status: unknown = Reflect.get(error, 'statusCode') ?? Reflect.get(error, 'status')
  return typeof status === 'number' && status >= 300 && status < 500
}

/** `beforeSend` of the app: drops expected HTTP answers and scrubs the rest. */
export function sentryBeforeSend(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  return isMiddlewareHttpAnswer(event, hint.originalException) ? null : scrubSentryEvent(event)
}

/**
 * Default integrations minus the browser session tracking, which reports
 * every page visit (release health) and not only errors.
 */
function withoutSessionTracking<Integration extends { name: string }>(integrations: Integration[]): Integration[] {
  return integrations.filter(integration => integration.name !== 'BrowserSession')
}

/**
 * Reads the settings from variables named as in `.env.example`, through
 * `read` (the process environment, the Worker variables). The release falls
 * back to the app version, then to the version written in at build time.
 */
export function sentrySettingsFrom(read: (name: string) => string | undefined, buildRelease?: string): SentrySettings {
  return {
    dsn: read('NUXT_PUBLIC_SENTRY_DSN'),
    environment: read('NUXT_PUBLIC_SENTRY_ENVIRONMENT'),
    release: read('NUXT_PUBLIC_SENTRY_RELEASE') || read('NUXT_PUBLIC_APP_VERSION') || buildRelease
  }
}

/**
 * `Sentry.init` options of the app. Errors only: tracing, profiling, session
 * replay, session tracking and the feedback widget stay off.
 */
export function sentryInitOptions({ dsn, environment, release }: SentrySettings) {
  return {
    dsn: dsn || undefined,
    enabled: !!dsn,
    environment: environment || undefined,
    release: release || undefined,
    dataCollection: SENTRY_DATA_COLLECTION,
    beforeSend: sentryBeforeSend,
    beforeBreadcrumb: scrubSentryBreadcrumb,
    integrations: withoutSessionTracking
  }
}
