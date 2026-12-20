// SPDX-License-Identifier: MIT
import type { ErrorEvent } from '@sentry/nuxt'
import { describe, expect, it } from 'vitest'
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentryText,
  scrubSentryUrl,
  SENTRY_DATA_COLLECTION,
  sentryBeforeSend,
  sentryInitOptions
} from '~~/shared/utils/sentry'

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
    expect(options.dataCollection).toBe(SENTRY_DATA_COLLECTION)
  })

  it('collects no user, cookie, header, body or query data', () => {
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false
    })
  })
})

describe('sentry url scrubbing', () => {
  it('drops the query string and fragment', () => {
    expect(scrubSentryUrl('https://app.example.com/reset-password?token=abc123&x=1#top')).toBe('https://app.example.com/reset-password')
    expect(scrubSentryUrl('/api/auth/callback/github?code=oauth-code&state=s')).toBe('/api/auth/callback/github')
  })

  it('masks a token or id in the path', () => {
    expect(scrubSentryUrl('/accept-invitation/8f2c6d1e-4b7a-4c55-9a0e-123456789abc')).toBe('/accept-invitation/[Filtered]')
    expect(scrubSentryUrl('/acme/members')).toBe('/acme/members')
  })

  it('masks query values written in a message', () => {
    expect(scrubSentryText('[GET] "/api/auth/verify-email?token=secret&callbackURL=/": 400'))
      .toBe('[GET] "/api/auth/verify-email?token=[Filtered]&callbackURL=[Filtered]": 400')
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

  it('leaves no token in the transaction, the message, the exception or the breadcrumbs', () => {
    const serialized = JSON.stringify(scrubSentryEvent(event))

    for (const secret of ['k1', 't1', 't2', 't3', 's1', 'b1', 'sig-777', 'p1', 'w1', 'olivia', '203.0.113.7'])
      expect(serialized).not.toContain(secret)
    expect(scrubSentryEvent(event).breadcrumbs).toEqual([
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

  it('drops a redirect, a 401, a 403 or a 404 thrown by the app', () => {
    for (const statusCode of [302, 401, 403, 404])
      expect(sentryBeforeSend(event, { originalException: Object.assign(new Error('x'), { statusCode }) })).toBeNull()
    expect(sentryBeforeSend(event, { originalException: { status: 401 } })).toBeNull()
  })

  it('keeps a server error or an error without a status', () => {
    expect(sentryBeforeSend(event, { originalException: Object.assign(new Error('x'), { statusCode: 500 }) })).toEqual(event)
    expect(sentryBeforeSend(event, { originalException: new Error('x') })).toEqual(event)
    expect(sentryBeforeSend(event, {})).toEqual(event)
  })
})
