# Optional Sentry error tracking

The app can report its errors to [Sentry](https://sentry.io) from the browser,
the Node server and the Cloudflare Worker, through the
[Sentry Nuxt SDK](https://docs.sentry.io/platforms/javascript/guides/nuxt/)
(`@sentry/nuxt`). It is off by default: a build without a DSN contains none of
the SDK, sends nothing and needs no Sentry account, in development, CI and
production alike.

## What is reported

Errors only:

- uncaught browser errors and unhandled promise rejections, and Vue errors;
- server errors with a 5xx status, from Nitro routes, middleware and SSR.

Expected HTTP answers (redirects, 401, 403, 404 and other 4xx) are not
reported. Performance tracing, profiling, session replay, the feedback widget
and session tracking (release health) stay off: the options set no sample rate
and add no integration. Turning one on is a separate choice, with its own cost,
consent and privacy review.

Each event carries the `environment` and the `release`. The release defaults to
the version of the build (README › Version), so an event points at a tag or a
commit.

## What is never sent

`shared/sentry.ts` holds the options of the three runtimes:

- `SENTRY_DATA_COLLECTION` turns off what the SDK collects by default: the user
  and their IP address, cookies, request and response headers (so the
  `Authorization` header and the session cookie), request and response bodies
  (so passwords and Stripe payloads), URL query strings (reset and verification
  tokens, OAuth codes), database query data and local variables of stack frames.
- `scrubSentryEvent`, the last step before an event leaves the app, removes
  again the user and the request cookies, headers, body and query string that
  an integration may have set.
- Every URL of an event (request, transaction, `path` and `url` of the
  contexts, breadcrumbs, and URLs or paths written inside messages) loses its query
  string and fragment, the secret routes of the access log
  (`shared/utils/urlSecrets.ts`, such as the password reset token) are
  redacted, and a path segment of 20 or more letters, digits, `-` or `_`
  (invitation ids, tokens, file keys) is masked as `[Filtered]`.
- Console breadcrumbs are dropped: a log line may print anything.

No user, organization or tenant id is attached to events. The SDK also replaces
keys such as `password` or `auth` with `[Filtered]` on its own.

`tests/unit/sentry.test.ts` checks these rules. Review them before adding a tag
or context: an event must not identify a person or an organization.

## Set up

1. Create a project of the **Nuxt** platform in Sentry and copy its DSN.
2. Set `NUXT_PUBLIC_SENTRY_DSN` when you **build**. Without it at build time,
   the SDK is not built in and no later variable turns it on.
3. Give the server the same variables when it **starts** (below). A value at
   start overrides the one of the build, except in the browser of a visitor
   who lands on a prerendered page (below): set the same values at build too.

| Variable | When | Purpose |
| --- | --- | --- |
| `NUXT_PUBLIC_SENTRY_DSN` | build and start | DSN of the Sentry project. Empty: Sentry stays off. |
| `NUXT_PUBLIC_SENTRY_ENVIRONMENT` | start | `production`, `staging`… Default: none (Sentry shows `production`). |
| `NUXT_PUBLIC_SENTRY_RELEASE` | start | Release name. Default: the version of the build. |
| `SENTRY_AUTH_TOKEN` | build | Uploads the source maps (below). Never give it to the server. |
| `SENTRY_ORG`, `SENTRY_PROJECT` | build | Slugs of the organization and project the maps go to. |

The DSN is public by design: the browser needs it, and it only allows sending
events.

### Node server (Coolify, Docker, `node .output/server/index.mjs`)

`app/sentry/sentry.server.config.ts` is bundled into the server build and
starts the SDK at server start: no `node --import` flag is needed. It reads
`NUXT_PUBLIC_SENTRY_*` from the environment of the server.

### Cloudflare Workers (`cloudflare-module` preset)

`app/sentry/sentry.cloudflare.config.ts` gives the options to the Worker entry,
which the SDK wraps with `withSentry` of `@sentry/cloudflare`. A Worker has no
process environment: set `NUXT_PUBLIC_SENTRY_DSN` (and the other variables if
needed) as a Worker variable, in `vars` of `wrangler.jsonc` or in the dashboard.
The DSN must also be set when building. `nodejs_compat`, which the preset
already enables, is required. Only the `cloudflare-module` preset is supported,
not `cloudflare-worker` or the deprecated `cloudflare-pages`.

### Browser

`app/sentry/sentry.client.config.ts` reads the runtime config
(`public.sentry`), so the variables given to the server at start also reach the
browser, with one exception. The home and pricing pages are prerendered, and
their HTML carries the `public.sentry` values of the build: a visitor who lands
there reports browser errors with the build's DSN, environment and release for
the whole visit. Build with the values you run with, and rebuild to change them
(`docs/SELF_HOSTING_NODE.md` › Run).

## Source maps

Without `SENTRY_AUTH_TOKEN`, the build writes no source map: stack traces point
at the minified files, which is readable for the server and harder for the
browser.

With `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` at build time, the
build writes the server maps and "hidden" client maps (no `sourceMappingURL`
comment), uploads them to Sentry under the release, then deletes every `.map`
file from `.output`: the maps are never served. Give the token to the build
step only, as a CI secret, never to the running server or the browser.

## Check it works

After deploying with a DSN, throw an error on purpose, for example from a
temporary server route:

```ts
// server/api/sentry-check.get.ts, delete it afterwards
export default defineEventHandler(() => {
  throw new Error('Sentry check')
})
```

and, in the browser, from code of a page (an error typed in the browser
developer tools is not captured). The issue shows up in Sentry with the
environment, the release and, with uploaded maps, the original source lines.
Check that its request has no cookie, header or query string.

The `smoke-sentry` CI job builds with a DSN and checks that the server starts,
the browser bundle carries the SDK and no source map is left in `.output`.

## Turn it off

Leave `NUXT_PUBLIC_SENTRY_DSN` unset at build time: the module is not loaded
and the SDK is not built in. To remove it from a fork for good, delete
`app/sentry/`, `shared/sentry.ts`, `tests/unit/sentry.test.ts`, the
`sentry` lines of `nuxt.config.ts` and `server/utils/runtimeConfig.ts`, the
`smoke-sentry` CI job, and the `@sentry/nuxt` dependency.
