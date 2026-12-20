// SPDX-License-Identifier: MIT
import type { Breadcrumb, ErrorEvent, EventHint, init } from '@sentry/nuxt'

/**
 * Settings of the optional Sentry error tracking (docs/SENTRY.md), shared by
 * the browser, Node and Cloudflare configs. Sentry only starts with a DSN.
 */
export interface SentrySettings {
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

/** Drops the query string and fragment of a URL and masks the token-like path segments. */
export function scrubSentryUrl(url: string): string {
  const path = url.split(/[?#]/, 1)[0] ?? ''
  return path.split('/').map(segment => TOKEN_SEGMENT.test(segment) ? FILTERED : segment).join('/')
}

/** Masks the query parameter values written inside a free text, such as an error message. */
export function scrubSentryText(text: string): string {
  return text.replace(QUERY_PARAM, `$1=${FILTERED}`)
}

const URL_DATA_KEYS = ['url', 'from', 'to'] as const

/** Keeps a breadcrumb without its URL query strings; drops console output, which may print anything. */
export function scrubSentryBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === 'console')
    return null
  const data = breadcrumb.data && { ...breadcrumb.data }
  if (data) {
    for (const key of URL_DATA_KEYS) {
      const value = data[key]
      if (typeof value === 'string')
        data[key] = scrubSentryUrl(value)
    }
  }
  return {
    ...breadcrumb,
    ...(breadcrumb.message === undefined ? {} : { message: scrubSentryText(breadcrumb.message) }),
    ...(data ? { data } : {})
  }
}

/**
 * Last filter before an error leaves the app, behind SENTRY_DATA_COLLECTION:
 * removes the user and the request data an integration may still have set,
 * and the query strings left in URLs and messages.
 */
export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, ...rest } = event
  const scrubbed: ErrorEvent = { ...rest }
  if (event.request) {
    const { cookies: _cookies, headers: _headers, data: _data, query_string: _query, env: _env, ...request } = event.request
    scrubbed.request = request.url === undefined ? request : { ...request, url: scrubSentryUrl(request.url) }
  }
  if (event.transaction)
    scrubbed.transaction = scrubSentryUrl(event.transaction)
  if (event.message)
    scrubbed.message = scrubSentryText(event.message)
  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map(value => value.value === undefined ? value : { ...value, value: scrubSentryText(value.value) })
    }
  }
  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs
      .map(scrubSentryBreadcrumb)
      .filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null)
  }
  return scrubbed
}

/**
 * Whether an error is an expected HTTP answer (a redirect, a 401, a 403, a
 * 404), which is not a fault of the app. The Nitro error hook of Sentry
 * already skips them, but its server middleware wrapper reports every error a
 * middleware throws, such as the 401 of the admin guard.
 */
export function isExpectedHttpError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null)
    return false
  const status: unknown = Reflect.get(error, 'statusCode') ?? Reflect.get(error, 'status')
  return typeof status === 'number' && status >= 300 && status < 500
}

/** `beforeSend` of the app: drops expected HTTP answers and scrubs the rest. */
export function sentryBeforeSend(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  return isExpectedHttpError(hint.originalException) ? null : scrubSentryEvent(event)
}

/**
 * Default integrations minus the browser session tracking, which reports
 * every page visit (release health) and not only errors.
 */
export function withoutSessionTracking<Integration extends { name: string }>(integrations: Integration[]): Integration[] {
  return integrations.filter(integration => integration.name !== 'BrowserSession')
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
