// SPDX-License-Identifier: MIT
import type { ErrorEvent } from '@sentry/nuxt'
import { describe, expect, it } from 'vitest'
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentryText,
  scrubSentryUrl,
  sentryBeforeSend,
  sentryInitOptions,
  sentrySettingsFrom
} from '~~/shared/sentry'

// Sentry is optional (docs/SENTRY.md). When on, an error event must not carry
// the user, their cookies or headers, a request body, or a token from a URL.

describe('sentry options', () => {
  it('stays off without a DSN', () => {
    expect(sentryInitOptions({})).toMatchObject({ dsn: undefined, enabled: false })
    expect(sentryInitOptions({ dsn: '' })).toMatchObject({ enabled: false })
  })

  it('reports errors only, with the environment and release', () => {
    const options = sentryInitOptions({ dsn: 'https://key@o1.ingest.sentry.io/1', environment: 'production', release: 'v0.4.0' })

    expect(options).toMatchObject({ enabled: true, environment: 'production', release: 'v0.4.0' })
    expect(options).not.toHaveProperty('tracesSampleRate')
    expect(options.integrations([{ name: 'Dedupe' }, { name: 'BrowserSession' }])).toEqual([{ name: 'Dedupe' }])
  })

  it('collects no user, cookie, header, body or query data', () => {
    expect(sentryInitOptions({ dsn: 'https://key@o1.ingest.sentry.io/1' }).dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false
    })
  })

  it('reads the variables of .env.example, the release falling back to the app version, then the build', () => {
    const vars: Record<string, string> = { NUXT_PUBLIC_SENTRY_DSN: 'dsn', NUXT_PUBLIC_SENTRY_ENVIRONMENT: 'staging' }
    expect(sentrySettingsFrom(name => vars[name], 'v0.4.0')).toEqual({ dsn: 'dsn', environment: 'staging', release: 'v0.4.0' })
    vars.NUXT_PUBLIC_APP_VERSION = 'v0.4.1'
    expect(sentrySettingsFrom(name => vars[name], 'v0.4.0').release).toBe('v0.4.1')
    vars.NUXT_PUBLIC_SENTRY_RELEASE = 'custom'
    expect(sentrySettingsFrom(name => vars[name]).release).toBe('custom')
  })
})

describe('sentry url scrubbing', () => {
  it('drops the query string and fragment', () => {
    expect(scrubSentryUrl('https://app.example.com/reset-password?token=abc123&x=1#top')).toBe('https://app.example.com/reset-password')
    expect(scrubSentryUrl('/api/auth/callback/github?code=oauth-code&state=s')).toBe('/api/auth/callback/github')
  })

  it('redacts the secret routes of the access log', () => {
    expect(scrubSentryUrl('/api/auth/reset-password/short')).toBe('/api/auth/reset-password/:token')
  })

  it('masks a token or id in the path', () => {
    expect(scrubSentryUrl('/accept-invitation/8f2c6d1e-4b7a-4c55-9a0e-123456789abc')).toBe('/accept-invitation/[Filtered]')
    expect(scrubSentryUrl('/acme/members')).toBe('/acme/members')
  })

  it('masks query values written in a message', () => {
    expect(scrubSentryText('[GET] "/api/auth/verify-email?token=secret&callbackURL=/": 400'))
      .toBe('[GET] "/api/auth/verify-email": 400')
    expect(scrubSentryText('failed with token=abc?x=1')).toBe('failed with token=abc?x=[Filtered]')
  })

  it('scrubs the paths written in a message', () => {
    expect(scrubSentryText('[GET] "/api/auth/reset-password/abc": 500')).toBe('[GET] "/api/auth/reset-password/:token": 500')
    expect(scrubSentryText('no invitation https://app.example.com/accept-invitation/8f2c6d1e-4b7a-4c55-9a0e-123456789abc here'))
      .toBe('no invitation https://app.example.com/accept-invitation/[Filtered] here')
    expect(scrubSentryText('Cannot read properties of undefined')).toBe('Cannot read properties of undefined')
  })
})

describe('sentry event scrubbing', () => {
  const event: ErrorEvent = {
    type: undefined,
    message: 'failed /api/x?apiKey=k1',
    transaction: 'GET /verify?token=t1',
    user: { id: 'user-1', email: 'olivia@example.com', ip_address: '203.0.113.7' },
    request: {
      url: 'https://app.example.com/api/auth/reset-password?token=t2',
      method: 'POST',
      cookies: { 'better-auth.session_token': 's1' },
      headers: { 'authorization': 'Bearer b1', 'stripe-signature': 'sig-777' },
      data: { password: 'p1' },
      query_string: 'token=t2'
    },
    exception: { values: [{ type: 'FetchError', value: '[POST] "/api/stripe/webhook?secret=w1": 500' }] },
    contexts: { nuxt: { method: 'GET', path: '/api/auth/reset-password/r1-token' } },
    breadcrumbs: [
      { category: 'console', message: 'session s1' },
      { category: 'fetch', data: { url: '/api/auth/get-session?disableCookieCache=true', method: 'GET' } },
      { category: 'navigation', data: { from: '/signin?redirect=/x', to: '/reset-password?token=t3' } }
    ]
  }

  it('removes the user and the request cookies, headers, body and query', () => {
    const scrubbed = scrubSentryEvent(event)

    expect(scrubbed.user).toBeUndefined()
    expect(scrubbed.request).toEqual({ url: 'https://app.example.com/api/auth/reset-password', method: 'POST' })
  })

  it('leaves no token in the transaction, the message or the exception', () => {
    const { breadcrumbs: _breadcrumbs, ...scrubbed } = scrubSentryEvent(event)
    const serialized = JSON.stringify(scrubbed)

    for (const secret of ['k1', 't1', 't2', 'r1-token', 'b1', 'sig-777', 'p1', 'w1', 'olivia', '203.0.113.7'])
      expect(serialized).not.toContain(secret)
  })

  it('drops console breadcrumbs and the query strings of the others', () => {
    expect(event.breadcrumbs?.map(scrubSentryBreadcrumb)).toEqual([
      null,
      { category: 'fetch', data: { url: '/api/auth/get-session', method: 'GET' } },
      { category: 'navigation', data: { from: '/signin', to: '/reset-password' } }
    ])
  })

  it('does not change the event it is given', () => {
    const copy = structuredClone(event)
    scrubSentryEvent(event)

    expect(event).toEqual(copy)
  })

  it('keeps a breadcrumb without data as it is', () => {
    expect(scrubSentryBreadcrumb({ category: 'ui.click', message: 'button.cursor-pointer' }))
      .toEqual({ category: 'ui.click', message: 'button.cursor-pointer' })
  })
})

describe('sentry expected http errors', () => {
  const event: ErrorEvent = { type: undefined, message: 'boom' }
  const fromMiddleware: ErrorEvent = {
    type: undefined,
    exception: { values: [{ type: 'Error', value: 'Unauthorized', mechanism: { type: 'auto.middleware.nuxt', handled: false } }] }
  }
  const httpError = (statusCode: number) => Object.assign(new Error('x'), { statusCode })

  it('drops a redirect, a 401, a 403 or a 404 the middleware wrapper reports', () => {
    for (const statusCode of [302, 401, 403, 404])
      expect(sentryBeforeSend(fromMiddleware, { originalException: httpError(statusCode) })).toBeNull()
    expect(sentryBeforeSend(fromMiddleware, { originalException: { status: 401 } })).toBeNull()
  })

  it('keeps a server error, an error without a status and a 4xx reported elsewhere', () => {
    expect(sentryBeforeSend(fromMiddleware, { originalException: httpError(500) })).toEqual(fromMiddleware)
    expect(sentryBeforeSend(fromMiddleware, { originalException: new Error('x') })).toEqual(fromMiddleware)
    expect(sentryBeforeSend(event, { originalException: httpError(404) })).toEqual(event)
    expect(sentryBeforeSend(event, {})).toEqual(event)
  })
})
