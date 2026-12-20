// SPDX-License-Identifier: MIT
// What a URL must lose before it is written to a log or sent to an error
// tracker: its query string and fragment, and the secrets of its path.

/**
 * Routes that carry a secret in the path itself: a value whose possession
 * grants an action, not an identifier. Everything after `prefix` is
 * replaced with `placeholder`, named after the route parameter.
 *
 * - `/api/auth/reset-password/:token`: better-auth's password reset link
 *   (`requestPasswordResetCallback`, better-auth 1.4.1).
 *
 * Other dynamic routes carry identifiers that need a session to act on, and
 * other better-auth tokens travel in the query, which is never logged.
 * Shared by the access log and the Sentry event scrubbing.
 */
const SECRET_PATH_ROUTES: readonly { prefix: readonly string[], placeholder: string }[] = [
  { prefix: ['api', 'auth', 'reset-password'], placeholder: ':token' }
]

// One or more raw or percent-encoded slashes.
const SEPARATOR = '(?:/|%2F)+'

// Deliberately broader than the router: the prefix matches in any case, after
// any leading segments (an `app.baseURL`), across repeated or encoded slashes.
const SECRET_PATH_PATTERNS = SECRET_PATH_ROUTES.map(({ prefix, placeholder }) => ({
  pattern: new RegExp(`((?:^|/|%2F)${prefix.join(SEPARATOR)}${SEPARATOR}).+$`, 'i'),
  placeholder
}))

/** Replaces the secret segments of `SECRET_PATH_ROUTES` with their placeholder. */
export function redactSecretPathSegments(path: string): string {
  return SECRET_PATH_PATTERNS.reduce(
    (redacted, { pattern, placeholder }) => redacted.replace(pattern, (_match, kept: string) => `${kept}${placeholder}`),
    path
  )
}

/** Cuts a URL at the first raw `?` or `#`. */
export function cutUrlQuery(url: string): string {
  const cut = url.search(/[?#]/)
  return cut === -1 ? url : url.slice(0, cut)
}
