// SPDX-License-Identifier: MIT
/**
 * Access log policy: what a request line contains and when it is written.
 *
 * Pure functions, no framework import, so the redaction rules are tested
 * directly. The line never carries headers, bodies, the query string, the
 * fragment or a secret path segment: those can hold reset tokens, OAuth codes
 * or session identifiers.
 */
import { cutUrlQuery, redactSecretPathSegments } from '~~/shared/utils/urlSecrets'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type LogFormat = 'text' | 'json'

export interface AccessLogEntry {
  method: string
  path: string
  status: number
  durationMs: number
  requestId: string
  timestamp: Date
}

const LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error']
const FORMATS: readonly LogFormat[] = ['text', 'json']

/** `NUXT_LOG_LEVEL`: unset, empty or unknown values fall back to `info`. */
export function parseLogLevel(value: string | undefined): LogLevel {
  const level = value?.trim().toLowerCase()
  return LEVELS.find(candidate => candidate === level) ?? 'info'
}

/** `NUXT_LOG_FORMAT`: unset, empty or unknown values fall back to `text`. */
export function parseLogFormat(value: string | undefined): LogFormat {
  const format = value?.trim().toLowerCase()
  return FORMATS.find(candidate => candidate === format) ?? 'text'
}

/** 5xx responses are errors, 4xx warnings, everything else info. */
export function accessLogLevel(status: number): LogLevel {
  if (status >= 500) {
    return 'error'
  }
  if (status >= 400) {
    return 'warn'
  }
  return 'info'
}

/** Whether an entry at `entryLevel` passes the configured minimum level. */
export function shouldLog(entryLevel: LogLevel, configuredLevel: LogLevel): boolean {
  return LEVELS.indexOf(entryLevel) >= LEVELS.indexOf(configuredLevel)
}

const ABSOLUTE_URL = /^[a-z][a-z\d+.-]*:\/\/[^/?#]*/i
// C0 controls, space, DEL, C1 controls (NEL among them) and the Unicode line
// and paragraph separators: escaped so a path cannot split or forge a line.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\x00-\x20\x7F-\x9F\u2028\u2029]/g

/**
 * Returns the path of a request URL without its query string or fragment,
 * with the secret segments of `SECRET_PATH_ROUTES` replaced by a placeholder.
 *
 * The URL is cut at the first raw `?` or `#` before anything else, and the
 * path is logged as received (still percent-encoded): it is never decoded, so
 * a malformed encoding cannot throw and an encoded `%3F` or `%23` inside a
 * segment stays part of the path instead of becoming a separator. An absolute
 * URL keeps only its pathname.
 */
export function sanitizeLogPath(url: string): string {
  const path = redactSecretPathSegments(cutUrlQuery(url).replace(ABSOLUTE_URL, ''))
  // Percent-encoded as UTF-8 bytes, like the rest of the path: `%0A`, `%C2%85`, `%E2%80%A8`.
  const escaped = path.replace(UNSAFE_CHARS, encodeURIComponent)
  return escaped.startsWith('/') ? escaped : `/${escaped}`
}

/** Formats one access log line; the path is always passed through `sanitizeLogPath`. */
export function formatAccessLog(entry: AccessLogEntry, format: LogFormat): string {
  const level = accessLogLevel(entry.status)
  const timestamp = entry.timestamp.toISOString()
  const path = sanitizeLogPath(entry.path)
  if (format === 'json') {
    return JSON.stringify({
      timestamp,
      level,
      method: entry.method,
      path,
      status: entry.status,
      durationMs: entry.durationMs,
      requestId: entry.requestId
    })
  }
  return `[${timestamp}] ${level.toUpperCase()} ${entry.method} ${path} ${entry.status} ${entry.durationMs}ms request_id=${entry.requestId}`
}

export interface NuxtErrorPageRequest {
  /** Request path, query included. */
  path: string
  /** Value of the `x-nuxt-error` request header. */
  nuxtErrorHeader: string | undefined
  /** Whether the request was made in-process (node-mock-http sets `req.__unenv__`). */
  internal: boolean
}

const NUXT_ERROR_PAGE_PATH = /\/__nuxt_error$/

/**
 * Whether a request is the sub-request Nuxt's error handler makes to render
 * an HTML error page (@nuxt/nitro-server 4.2.1 runtime/handlers/error.js: an
 * in-process `localFetch` of `<baseURL>/__nuxt_error` with `x-nuxt-error`).
 * Its line would duplicate the one of the request that failed.
 *
 * All three markers are required, so a client cannot drop its own line by
 * sending `x-nuxt-error`, nor hide a request to `/__nuxt_error`. On presets
 * where every request is in-process (`cloudflare-module`), a request to
 * `/__nuxt_error` with that header remains unlogged.
 */
export function isNuxtErrorPageSubrequest({ path, nuxtErrorHeader, internal }: NuxtErrorPageRequest): boolean {
  return internal && !!nuxtErrorHeader && NUXT_ERROR_PAGE_PATH.test(cutUrlQuery(path))
}

const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/

/**
 * Returns the inbound `x-request-id` when it is 1-128 characters of
 * `[A-Za-z0-9._:-]`, otherwise a new UUID (global Web Crypto, available on
 * Node 18+ and Cloudflare Workers).
 */
export function resolveRequestId(header: string | undefined): string {
  return header && SAFE_REQUEST_ID.test(header) ? header : crypto.randomUUID()
}
