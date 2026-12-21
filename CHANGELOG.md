# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.0] - 2026-12-21

Two changes need action before upgrading, marked **Breaking** below: set `NUXT_APP_URL` and every
`NUXT_PUBLIC_*` value at build time, since the prerendered home and pricing pages keep the build's
public settings ([#227](https://github.com/juherr/nuxt-saas-starter/issues/227)); and move any
customization of `AppNavbar`, `SiteNavigation` or `UserNavigation` to the new
`app/layouts/components/AppHeader.vue` and `AppFooter.vue`
([#222](https://github.com/juherr/nuxt-saas-starter/issues/222)).

### Changed

- **Breaking** for apps that customized the public navigation: `AppNavbar`, `SiteNavigation` and
  `UserNavigation` are removed. The public pages share a new header, footer and mobile menu adapted from
  [nuxt-ui-templates/saas](https://github.com/nuxt-ui-templates/saas): the header shows Sign in and
  Sign up to guests and Dashboard and an account menu once signed in, the locale and colour mode
  switches move into it, and the footer links the repository's docs, changelog, releases and issues.
  Copied files are listed in `THIRD_PARTY_NOTICES.md`
  ([#222](https://github.com/juherr/nuxt-saas-starter/issues/222),
  [#228](https://github.com/juherr/nuxt-saas-starter/pull/228))
- The home page is rebuilt on the template's landing (hero, feature sections, feature grid, call to
  action) with copy written for the starter in English, French, Japanese and Simplified Chinese, and
  only the starter's own screenshots: no third-party image or video
  ([#223](https://github.com/juherr/nuxt-saas-starter/issues/223),
  [#229](https://github.com/juherr/nuxt-saas-starter/pull/229))
- The pricing page is rebuilt on Nuxt UI's `UPricingPlans` and reads every plan from
  `/api/public/plans`, so it shows the free plan and each `PLAN_TIERS` tier (Pro+ included) with its
  monthly or yearly price, seat price, yearly savings and trial, formatted for the visitor's locale.
  The hard-coded Enterprise card becomes a "Need more?" contact section, a translated FAQ is added,
  and the free plan's button now goes to sign-up (or the dashboard) instead of the repository
  ([#224](https://github.com/juherr/nuxt-saas-starter/issues/224),
  [#230](https://github.com/juherr/nuxt-saas-starter/pull/230))
- **Breaking** for deployments that give public settings only when the server starts: the home and
  pricing pages are prerendered in every locale, each with its own Open Graph image
  (app name, page title and description) drawn at build time: the server never renders one. Set
  `NUXT_APP_URL` at build so the image URLs are absolute; a build with network access fetches Noto
  Sans JP and SC from Google Fonts for the Japanese and Chinese images. Those pages keep the public
  settings of the build: a `NUXT_PUBLIC_*` value given only when the server starts is ignored there,
  so set them at build (`docs/SELF_HOSTING_NODE.md`). `@nuxt/ui` moves to 4.13
  ([#227](https://github.com/juherr/nuxt-saas-starter/issues/227),
  [#231](https://github.com/juherr/nuxt-saas-starter/pull/231))

## [0.4.0] - 2026-12-20

One change needs action before upgrading, marked **Breaking** below: an app that reads plan limits
must drop `leads`, `sms` and `stormMaps` and read the seat cap with `getSeatLimit`
([#68](https://github.com/juherr/nuxt-saas-starter/issues/68)). With Stripe configured, the server
now enforces the seat cap: check that no organization relies on more members than its seats.

### Added

- Optional Sentry error tracking for the browser, the Node server and Cloudflare Workers, on when
  `NUXT_PUBLIC_SENTRY_DSN` is set at build time: errors only, no user, cookie, header, body or query
  string, and source maps uploaded then deleted when `SENTRY_AUTH_TOKEN` is set (`docs/SENTRY.md`)
  ([#165](https://github.com/juherr/nuxt-saas-starter/issues/165),
  [#217](https://github.com/juherr/nuxt-saas-starter/pull/217))

### Changed

- The members page and its invite form (seat and upgrade dialogs, toasts) are translated in English,
  French, Japanese and Simplified Chinese, organization
  role labels included, and its icon-only buttons have accessible names
  ([#136](https://github.com/juherr/nuxt-saas-starter/issues/136),
  [#216](https://github.com/juherr/nuxt-saas-starter/pull/216))
- **Breaking** for apps reading plan limits: the plan catalogue is neutral. `FeatureLimits` keeps
  `seats` (1 on the free tier, no cap on paid tiers), `removeBranding` and `apiAccess`, and drops the
  fork-only `leads`, `sms` and `stormMaps`. Plan feature lines are ids (`PlanFeature`) whose labels
  are translated in the four locales (`plans.features.*`), shared by the billing page, the upgrade
  and tier dialogs and `GET /api/public/plans`, which now returns ids instead of English text.
  `canAccess` and `canAccessFeature` take only the on/off limits; read the seat cap, `null` when
  uncapped, with the new `getSeatLimit`.
  `docs/PLANS_ARCHITECTURE.md` matches the code
  ([#68](https://github.com/juherr/nuxt-saas-starter/issues/68),
  [#214](https://github.com/juherr/nuxt-saas-starter/pull/214))
- The home page screenshots are WebP, about 230 KB instead of 870 KB, and the unused screenshots
  are gone ([#117](https://github.com/juherr/nuxt-saas-starter/issues/117),
  [#213](https://github.com/juherr/nuxt-saas-starter/pull/213))
- The starter presents itself as **Nuxt SaaS Starter**, with a new layered logo, favicons and web
  app icons, instead of the upstream HouseOfBetterAuth identity. `.env.example` uses `example.com`
  addresses and `nuxt_saas_starter` databases; existing `.env` files are not affected. The upstream
  credits stay in the README and the copyright lines
  ([#116](https://github.com/juherr/nuxt-saas-starter/issues/116),
  [#210](https://github.com/juherr/nuxt-saas-starter/pull/210))

### Removed

- The unused, deprecated `PLAN_LIMITS`, `getLimitsByStatus`, `canAccessFeatureByStatus` and
  `hasProSubscription` of `shared/utils/permissions.ts`: plan limits live in `shared/utils/plans.ts`
  ([#68](https://github.com/juherr/nuxt-saas-starter/issues/68),
  [#214](https://github.com/juherr/nuxt-saas-starter/pull/214))
- `StorageProvider.getUrl`, which nothing called and which fell back to bucket host names that
  are not public by default: a stored file's URL is the one `upload` returns, from the configured
  public URL ([#148](https://github.com/juherr/nuxt-saas-starter/issues/148),
  [#211](https://github.com/juherr/nuxt-saas-starter/pull/211))

### Fixed

- With Stripe configured, the server enforces the seat cap the invite form shows, which a direct
  API call could bypass. An invitation is refused (`INVITATION_LIMIT_REACHED`)
  once members plus pending invitations fill the seats, and accepting one or adding a member
  (`ORGANIZATION_MEMBERSHIP_LIMIT_REACHED`) once members do: one seat on the free tier, the
  purchased seats on a paid one (`docs/PLANS_ARCHITECTURE.md` › Seat cap)
  ([#215](https://github.com/juherr/nuxt-saas-starter/issues/215),
  [#218](https://github.com/juherr/nuxt-saas-starter/pull/218))
- A seat downgrade below the organization's members plus pending invitations is refused (400) by
  `POST /api/stripe/update-seats` and `preview-seat-change`; the billing page only compared it with
  the members
  ([#219](https://github.com/juherr/nuxt-saas-starter/issues/219),
  [#220](https://github.com/juherr/nuxt-saas-starter/pull/220))
- The home page Open Graph and Twitter image, `/screenshots/home.webp`, exists
  ([#117](https://github.com/juherr/nuxt-saas-starter/issues/117),
  [#213](https://github.com/juherr/nuxt-saas-starter/pull/213))
- The `favicon-96x96.png` icon declared in `nuxt.config.ts` exists
  ([#116](https://github.com/juherr/nuxt-saas-starter/issues/116),
  [#210](https://github.com/juherr/nuxt-saas-starter/pull/210))
- The onboarding page renders inside the default layout, with the navbar, footer, language and
  colour mode toggles of the other pages, instead of a bare page
  ([#69](https://github.com/juherr/nuxt-saas-starter/issues/69),
  [#209](https://github.com/juherr/nuxt-saas-starter/pull/209))

## [0.3.0] - 2026-12-20

One change needs action before upgrading, marked **Breaking** below: upgrade every deployment
through v0.2.x first, so that its API key upgrade query has run
([#162](https://github.com/juherr/nuxt-saas-starter/issues/162)).

### Changed

- Without Redis, the upload rate limit is kept in the new `upload_rate_limit` table, atomic across
  instances and Workers isolates, instead of `hub:kv` behind a per-process lock, which several
  instances or Cloudflare KV could exceed. Run `pnpm db:generate` (README, Upgrading to v0.3.0)
  ([#29](https://github.com/juherr/nuxt-saas-starter/issues/29),
  [#207](https://github.com/juherr/nuxt-saas-starter/pull/207))
- Creating an API key with a non-empty `metadata` is refused with 400 `METADATA_DISABLED`, and an
  empty or falsy one is not stored: keys belong to an organization and nothing reads their
  metadata ([#149](https://github.com/juherr/nuxt-saas-starter/issues/149),
  [#203](https://github.com/juherr/nuxt-saas-starter/pull/203))
- `POST /api/auth/subscription/upgrade` answers the same 404 to an organization the caller may
  not bill (not an owner) as to a subscription of another reference, instead of the plugin's 401,
  so the answer no longer tells whether a subscription belongs to that organization
  ([#17](https://github.com/juherr/nuxt-saas-starter/issues/17),
  [#205](https://github.com/juherr/nuxt-saas-starter/pull/205))
- `requireAuthSession`, `requireOrganizationRole` and `requireOrganizationPermission` moved from
  `server/utils/billing.ts` to `server/utils/organizationAccess.ts`: update the imports of routes
  added in a fork ([#164](https://github.com/juherr/nuxt-saas-starter/issues/164),
  [#204](https://github.com/juherr/nuxt-saas-starter/pull/204))

### Removed

- **Breaking**: the deprecated `api_key_organization` table. `pnpm db:generate` emits its
  `DROP TABLE`, and the API key upgrade query no longer moves the keys it linked: it only adds the
  foreign key `api_key.reference_id` → `organization.id` where it is missing. A deployment that
  skipped v0.2.x loses those links; the query then refuses while enabled keys belong to no
  organization (README, Upgrading to v0.3.0)
  ([#162](https://github.com/juherr/nuxt-saas-starter/issues/162),
  [#205](https://github.com/juherr/nuxt-saas-starter/pull/205))
- `syncSubscriptionQuantity` (`server/utils/stripe.ts`), which nothing called: seats change only
  through `/api/stripe/update-seats`, which the user confirms
  ([#83](https://github.com/juherr/nuxt-saas-starter/issues/83),
  [#203](https://github.com/juherr/nuxt-saas-starter/pull/203))

## [0.2.1] - 2026-11-30

One change needs action before upgrading, marked **Breaking** below: behind a proxy or a load
balancer, set `NUXT_TRUSTED_PROXIES` or `NUXT_CLIENT_IP_HEADER`, or every request records the
proxy's address and all clients share one sign-in rate-limit counter
([#179](https://github.com/juherr/nuxt-saas-starter/pull/179)). A `node-server` build configured
for Upstash REST that also receives `REDIS_URL` at run time now keeps its sessions in that Redis,
which logs users out unless it already holds them
([#177](https://github.com/juherr/nuxt-saas-starter/pull/177)).

### Added

- Coverage of the unit and component tests reported to Codecov from the CI `unit` job (OIDC,
  tokenless on fork pull requests), with a README badge; a pull request fails `codecov/patch`
  below 80% of its changed lines covered, and the auth, billing and org-access components each
  fail when their coverage drops more than 1% below the base or under a fixed floor (auth 73%,
  org-access 61%, billing 45%), while the project status stays informational;
  `pnpm test:ci:coverage` writes the HTML and LCOV reports to `tests/coverage`, and
  `pnpm coverage` now runs the same projects instead of the e2e suite too
  ([#175](https://github.com/juherr/nuxt-saas-starter/pull/175),
  [#190](https://github.com/juherr/nuxt-saas-starter/pull/190))

### Changed

- With the `node-server` preset, sessions go to Redis when `REDIS_URL` (or a `rediss://`
  `KV_URL`) is set when the server starts, even in a build made without it, so one artifact can
  run with or without Redis. Without it they stay in NuxtHub KV, whose driver is still chosen at
  build. Redis keys are unchanged: a deployment built with `REDIS_URL` keeps its sessions.
  Session reads and writes now go through the app's own Redis client, whose commands time out
  after 2 s with a single retry, so they fail faster during a Redis outage than with NuxtHub's
  default options. A build with an Upstash REST configuration (`KV_REST_API_*` or
  `UPSTASH_REDIS_REST_*`) that also gets `REDIS_URL` at run time, for the upload rate limiter,
  now keeps its sessions in that Redis instead of Upstash, which logs users out unless that
  Redis already holds them.
  `NUXT_REDIS_URL` is still not read ([#169](https://github.com/juherr/nuxt-saas-starter/issues/169))
  ([#177](https://github.com/juherr/nuxt-saas-starter/pull/177))

### Security

- **Breaking:** forwarded client IPs are trusted only from configured proxies. The audit log, Better
  Auth's rate limit and session IPs, and file audit entries record the socket address unless
  `NUXT_TRUSTED_PROXIES` (proxy IPs or CIDR ranges, read through `X-Forwarded-For` from the right)
  or `NUXT_CLIENT_IP_HEADER` (one header the edge sets, honoured only from a listed proxy when
  `NUXT_TRUSTED_PROXIES` is set) is set; a client could choose the IP these
  recorded through `X-Forwarded-For`. Behind a proxy, set one of them, or every request records
  the proxy's address and all clients share one sign-in rate-limit counter. The `cloudflare-module`
  build reads `cf-connecting-ip` by default
  ([#179](https://github.com/juherr/nuxt-saas-starter/pull/179))

## [0.2.0] - 2026-11-28

Three changes need action before upgrading, each marked **Breaking** below: the move of API keys to
their organization needs a maintenance window and makes this release a required step before the
next ones ([#145](https://github.com/juherr/nuxt-saas-starter/pull/145)), `create-admin.ts` needs
`NUXT_ADMIN_EMAIL` and `NUXT_ADMIN_PASSWORD`
([#133](https://github.com/juherr/nuxt-saas-starter/pull/133)), and S3 or R2 storage needs a valid
public URL ([#141](https://github.com/juherr/nuxt-saas-starter/pull/141)). For contributors, mise
replaces `.nvmrc` ([#140](https://github.com/juherr/nuxt-saas-starter/pull/140)).

### Added

- Public demo mode, enabled with `NUXT_PUBLIC_DEMO_MODE=true`: the sign-in page shows the demo
  accounts and can fill the form with them, sign-up, social sign-in and uploads are hidden or
  refused, and auth requests that would change the shared demo accounts, organizations, avatars
  or logos answer 403 `DEMO_MODE_RESTRICTED`. The admin data routes also hide audit logs,
  sessions, accounts, verifications, rate limits and API keys in demo mode
  ([#103](https://github.com/juherr/nuxt-saas-starter/pull/103),
  [#112](https://github.com/juherr/nuxt-saas-starter/pull/112),
  [#115](https://github.com/juherr/nuxt-saas-starter/pull/115))
- Deterministic demo data with `pnpm demo:seed`, and `pnpm demo:reset`, which wipes and reseeds a
  database only when `DEMO_RESET_CONFIRM` equals the hostname of `DATABASE_URL`
  ([#102](https://github.com/juherr/nuxt-saas-starter/pull/102))
- Demo workflow deploying to Cloudflare Workers from `main` after a green CI run and resetting the
  demo database nightly, documented in [docs/DEMO_DEPLOYMENT.md](docs/DEMO_DEPLOYMENT.md)
  ([#104](https://github.com/juherr/nuxt-saas-starter/pull/104))
- The build version (git tag, else `dev-<short sha>`) is shown in the footer and the dashboard
  sidebar; `NUXT_PUBLIC_APP_VERSION` overrides it
  ([#114](https://github.com/juherr/nuxt-saas-starter/pull/114))
- REUSE compliance: every source file carries an SPDX header, `REUSE.toml` covers the files that
  cannot, and a `reuse` CI job fails on a new file without one. The README explains how to license
  a new file ([#118](https://github.com/juherr/nuxt-saas-starter/pull/118))
- This changelog, following Keep a Changelog. Commit messages follow Conventional Commits, checked
  by a commitlint `commit-msg` hook and, on pull requests, on the title and the commits.
  `CONTRIBUTING.md` and a pull request template describe both
  ([#118](https://github.com/juherr/nuxt-saas-starter/pull/118))
- Deleting a user as an admin writes an audit log entry naming the admin, the removed user and the
  result, refused attempts included
  ([#139](https://github.com/juherr/nuxt-saas-starter/pull/139))

### Changed

- **Breaking:** API keys are owned by their organization through better-auth's API key plugin
  (`api_key.reference_id` holds the organization id), and the backfill script is removed. The
  build, `npx nuxt db migrate` and `pnpm dev` move the keys linked in `api_key_organization` to
  their organization, with no SQL to run by hand, and delete the disabled keys that belong to no
  organization. The upgrade needs a short maintenance window: back up the database and stop every
  instance of the previous release first, since it can no longer create a key afterwards, does not
  see or revoke the new keys, and rolling the app back does not restore its behaviour. The upgrade
  refuses, changing nothing, while an enabled key that is not linked belongs to no organization:
  such a key was already unlisted and could not be revoked. Its message prints the SQL that lists
  exactly those keys: delete them or move them to their organization as
  [Upgrading to organization-owned API keys](README.md#upgrading-to-organization-owned-api-keys)
  explains, then build again. `GET /api/health` answers 503 until the upgrade has run, which a
  Cloudflare build without `DATABASE_URL` does not do: run `npx nuxt db migrate` there. On the
  better-auth 1.4 schema, the generated migration still needs editing by hand: add the copy of
  `apiKey` into `api_key`, and delete the generated `DROP CONSTRAINT` on `api_key_organization`
  ([Upgrading from better-auth 1.4](README.md#upgrading-from-better-auth-14)).
  `api_key_organization` stays, deprecated, until
  [#162](https://github.com/juherr/nuxt-saas-starter/issues/162) removes it, so upgrade every
  deployment through v0.2.0. Deleting an organization deletes its keys through a database
  foreign key, and a key now survives the user who created it. Clients create a key with a
  top-level `organizationId` instead of `metadata.organizationId`
  ([#145](https://github.com/juherr/nuxt-saas-starter/pull/145))
- `pnpm typecheck` is a blocking CI check and must stay at zero errors
  ([#98](https://github.com/juherr/nuxt-saas-starter/pull/98))
- Rename the package to `nuxt-saas-starter`, declare it MIT in `package.json`, restore the NuxSaaS
  copyright notice in `LICENSE` next to every other holder, and point funding and repository links
  (`NUXT_APP_REPO` default, site navigation) to this project
  ([#118](https://github.com/juherr/nuxt-saas-starter/pull/118))
- GitHub Actions are pinned to commit SHAs, with their version in a comment that Dependabot updates
  ([#118](https://github.com/juherr/nuxt-saas-starter/pull/118))
- Package scripts, including dependencies' build scripts, run in pnpm's built-in shell
  (`shellEmulator`), so POSIX-style scripts behave the same on Windows
  ([#152](https://github.com/juherr/nuxt-saas-starter/pull/152))
- The toolchain is installed with [mise](https://mise.jdx.dev): `mise.toml` pins Node and replaces
  `.nvmrc`, which is removed: instead of `nvm use`, run `mise install`, then activate it with
  `mise activate` in your shell or prefix commands with `mise exec --` (see the README); pnpm stays
  pinned only by `packageManager` in `package.json`
  ([#140](https://github.com/juherr/nuxt-saas-starter/pull/140))

### Removed

- `NUXT_CF_HYPERDRIVE_ID` from `.env.example`: nothing read it, the Hyperdrive binding comes from
  `wrangler.jsonc` ([#104](https://github.com/juherr/nuxt-saas-starter/pull/104))

### Fixed

- `pnpm install --frozen-lockfile` no longer fails on the `better-sqlite3` build script under
  pnpm 12 ([#84](https://github.com/juherr/nuxt-saas-starter/pull/84))
- The pricing page sends a plan the Stripe plugin knows, so checkout no longer fails
  ([#89](https://github.com/juherr/nuxt-saas-starter/pull/89))
- The seat-change preview of a trialing subscription no longer crashes
  ([#85](https://github.com/juherr/nuxt-saas-starter/pull/85))
- Invitation emails link to the accept-invite page instead of a 404
  ([#86](https://github.com/juherr/nuxt-saas-starter/pull/86))
- The creator's referral code is copied onto a new organization
  ([#87](https://github.com/juherr/nuxt-saas-starter/pull/87))
- Signing in with an unverified email opens the verify-email dialog
  ([#88](https://github.com/juherr/nuxt-saas-starter/pull/88))
- Creating a user outside an endpoint no longer fails, and the profile page shows a linked GitHub
  account as linked ([#94](https://github.com/juherr/nuxt-saas-starter/pull/94))
- Danger buttons and other components using Nuxt UI v2 colour names or `ui` objects render with
  their intended style ([#96](https://github.com/juherr/nuxt-saas-starter/pull/96),
  [#97](https://github.com/juherr/nuxt-saas-starter/pull/97))
- Admin table filters naming an inherited key such as `toString` are ignored
  ([#95](https://github.com/juherr/nuxt-saas-starter/pull/95))
- Switching the home page screenshot tabs no longer flashes an empty panel
  ([#118](https://github.com/juherr/nuxt-saas-starter/pull/118))
- The members page role menu shows every role a member holds and adds or removes one role at a
  time instead of replacing the whole list; the last role cannot be removed
  ([#132](https://github.com/juherr/nuxt-saas-starter/pull/132))
- Users holding the admin role among several roles (`user,admin`) can reach the admin pages and
  API and delete other users' files, and the admin users page role menu adds or removes the
  clicked role instead of replacing the list ([#123](https://github.com/juherr/nuxt-saas-starter/pull/123))
- The dashboard's profile settings page and its notifications follow the selected language
  (English, French, Japanese or Simplified Chinese) instead of always showing English
  ([#127](https://github.com/juherr/nuxt-saas-starter/pull/127))
- Billing previews show the real next billing date: the trial end while trialing, and the current
  period end for a seat change on a yearly plan instead of a date a year from now
  ([#130](https://github.com/juherr/nuxt-saas-starter/pull/130))
- Cookies refreshed while a page renders on the server, such as the session cache set by
  `get-session`, now reach the browser and the later requests of the same render
  ([#131](https://github.com/juherr/nuxt-saas-starter/pull/131))
- Resending the verification email no longer claims an email was sent when delivery failed: the
  sign-in page shows a neutral message, and the server logs the failure as an error
  ([#128](https://github.com/juherr/nuxt-saas-starter/pull/128))
- The French, Japanese and Chinese pages translate the dashboard link and the home page features
  instead of showing raw message keys, and a key missing from a locale now falls back to English
  ([#129](https://github.com/juherr/nuxt-saas-starter/pull/129))
- A removed user, or a revoked session, loses access to the API routes at once instead of keeping
  it for up to five minutes through the session cookie cache
  ([#124](https://github.com/juherr/nuxt-saas-starter/pull/124))
- Deleting an account deletes the files the user uploaded, rows and stored objects. A file whose
  storage deletion fails is logged and kept for a later cleanup, without blocking the account
  deletion ([#125](https://github.com/juherr/nuxt-saas-starter/pull/125))
- Replacing or removing your avatar deletes the previous avatar file you uploaded, instead of
  leaving it in storage. A file another user uploaded at the same URL is kept
  ([#126](https://github.com/juherr/nuxt-saas-starter/pull/126))
- **Breaking:** `NUXT_ADMIN_EMAIL` and `NUXT_ADMIN_PASSWORD` no longer default to placeholder
  credentials: set both before running `node create-admin.ts`. The script now exits with code 1 and
  says what to fix when the admin cannot be created or a setting is missing, and an unreachable
  database fails after 10 seconds instead of hanging (`NUXT_DATABASE_CONNECT_TIMEOUT_MS`)
  ([#133](https://github.com/juherr/nuxt-saas-starter/pull/133))
- The Node self-hosting guide explains that the default `fs-lite` KV driver never removes expired
  sessions and rate-limit counters, recommends Redis in production, and gives a cron-able `find`
  command that clears them from `.data/kv`
  ([#134](https://github.com/juherr/nuxt-saas-starter/pull/134))
- **Breaking:** S3 or R2 storage without a valid public URL (unset, blank, not an absolute
  `http(s)://` URL, or carrying a query string or fragment) now refuses every upload with a 503 that
  names the variable to set, instead of storing a file with no URL and leaving the uploaded avatar
  empty. Set the bucket's public URL in `NUXT_FILE_MANAGER_STORAGE_S3_PUBLIC_URL` (S3), or in
  `NUXT_CF_R2_PUBLIC_URL` at build or `NUXT_FILE_MANAGER_STORAGE_R2_PUBLIC_URL` at runtime (R2)
  ([#141](https://github.com/juherr/nuxt-saas-starter/pull/141))
- Role labels show each role of a list, joined, instead of the raw value: the admin users page
  translates them (`User, Administrator` rather than the key `user.roles.user,admin`), the profile
  page badge reads `User, Administrator` rather than `user,admin`, and the members page badge reads
  `Owner, Admin` rather than `owner,admin`
  ([#144](https://github.com/juherr/nuxt-saas-starter/pull/144))

### Security

- `pnpm install` fails with `ERR_PNPM_TRUST_DOWNGRADE` when a package version has a lower trust
  level (provenance, trusted publisher) than versions published before it, which can reveal a
  compromised publish. This also applies to `pnpm install --frozen-lockfile` on versions already
  in the lockfile. On that error, update the lockfile to a newer release of the package that
  carries provenance; as a last resort, once the release is checked as legitimate, list its exact
  `name@version` under `trustPolicyExclude` in `pnpm-workspace.yaml`
  ([#152](https://github.com/juherr/nuxt-saas-starter/pull/152))
- A refused organization switch, such as one opened from another site's link, no longer makes
  the organization middleware redirect between organizations forever, which kept a server
  worker busy during server rendering. It now returns to the active organization when the user
  belongs to it, else shows the access-denied page
  ([#153](https://github.com/juherr/nuxt-saas-starter/pull/153))

## [0.1.0] - 2026-11-18

First release of the fork of
[HouseOfBetterAuth/nuxt-better-auth-saas](https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas)
as of 2025-12-14, itself built on NuxSaaS. Changes made before the fork are not itemised here.

### Added

- `GET /api/health` for load balancers: it answers 503 when the database is not configured or does
  not answer within 2 seconds ([#16](https://github.com/juherr/nuxt-saas-starter/pull/16)), and
  while the API key upgrade query has not run
  ([#145](https://github.com/juherr/nuxt-saas-starter/pull/145))
- Access log with one line per request, a request id echoed in `x-request-id`, and the
  `NUXT_LOG_LEVEL` and `NUXT_LOG_FORMAT` (text or JSON) settings
  ([#28](https://github.com/juherr/nuxt-saas-starter/pull/28))
- `pnpm db:backfill-api-keys`, which links existing API keys to their organization and, with
  `--disable-unlinked`, disables the keys it cannot link
  ([#23](https://github.com/juherr/nuxt-saas-starter/pull/23))
- CI workflow running lint, typecheck, unit and component tests, a build without any service
  configured, and a Node.js smoke test against PostgreSQL and Redis; Dependabot for npm and GitHub
  Actions ([#16](https://github.com/juherr/nuxt-saas-starter/pull/16),
  [#54](https://github.com/juherr/nuxt-saas-starter/pull/54))
- Self-hosting guide for Node.js ([docs/SELF_HOSTING_NODE.md](docs/SELF_HOSTING_NODE.md)), covering
  migrations, KV, uploads, access logs and reverse proxy settings
  ([upstream #15][upstream-15],
  [#27](https://github.com/juherr/nuxt-saas-starter/pull/27))
- `CLAUDE.md` files with the project commands and conventions for coding agents
  ([#65](https://github.com/juherr/nuxt-saas-starter/pull/65),
  [#82](https://github.com/juherr/nuxt-saas-starter/pull/82))

### Changed

- **Breaking:** upgrade better-auth and its Stripe plugin from 1.4 to 1.7. Existing databases need
  `pnpm db:generate` and a hand-edited migration (new `api_key` and `rate_limit` tables, a
  `NOT NULL` subscription status), as described in
  [Upgrading from better-auth 1.4](README.md#upgrading-from-better-auth-14). Verification values
  and rate limits now live in PostgreSQL, so password reset and account deletion links sent before
  the deploy stop working. An organization with a live subscription can no longer be deleted, and
  Google or GitHub sign-in no longer links to an account whose email is not verified
  ([#56](https://github.com/juherr/nuxt-saas-starter/pull/56))
- **Breaking:** API keys now belong to exactly one organization through the new
  `api_key_organization` table. Generate and apply its migration, then run
  `pnpm db:backfill-api-keys`: keys left unlinked are no longer listed and must be recreated (see
  [API Keys Scoped to Their Organization](docs/MIGRATION_CHECKLIST.md#api-keys-scoped-to-their-organization))
  ([#23](https://github.com/juherr/nuxt-saas-starter/pull/23))
- **Breaking:** require Node.js 26 and pnpm 12 (pinned through `packageManager`). Dependency build
  scripts are allow-listed in `pnpm-workspace.yaml`; TypeScript moves to 6, Vitest to 5 with a
  single `vitest.config.ts` (`unit`, `nuxt` and `e2e` projects, `pnpm test:ci` for CI), ESLint to
  10 ([#57](https://github.com/juherr/nuxt-saas-starter/pull/57),
  [#58](https://github.com/juherr/nuxt-saas-starter/pull/58))
- **Breaking:** upgrade the Stripe SDK to 23 and pin the client to its API version
  (`Stripe.API_VERSION`, `2026-10-28.endive`). The webhook endpoint must use the same version: since
  an endpoint's version cannot be changed, create a new one and put its signing secret in
  `NUXT_STRIPE_WEBHOOK_SECRET` (see [Stripe Webhook Setup](README.md#stripe-webhook-setup))
  ([#60](https://github.com/juherr/nuxt-saas-starter/pull/60))
- **Breaking:** uploads are limited by default to 5 MB and to PNG, JPEG, WebP and GIF images, whose
  content must match the declared type; SVG, HTML and executables are always refused. Widen the
  defaults with `NUXT_FILE_MANAGER_MAX_FILE_SIZE` and `NUXT_FILE_MANAGER_ALLOWED_MIME_TYPES`.
  Stored files get generated names, and `NUXT_LOCAL_PUBLIC_PATH` is now read at build time only
  ([#37](https://github.com/juherr/nuxt-saas-starter/pull/37))
- Upgrade Nuxt to 4.6, Nuxt UI to 4.12, `@nuxtjs/seo` to 6 (with `@nuxtjs/i18n` 10), ECharts to 6,
  VueUse to 15, React Email to 6 and wrangler to 4.163, along with the other dependencies within
  their majors ([#55](https://github.com/juherr/nuxt-saas-starter/pull/55),
  [#59](https://github.com/juherr/nuxt-saas-starter/pull/59))
- Resend and Stripe are optional: the server starts without `NUXT_RESEND_API_KEY` or
  `NUXT_STRIPE_SECRET_KEY`, and billing routes answer 503 until Stripe is configured
  ([upstream #14][upstream-14],
  [upstream #19][upstream-19])
- Billing routes act on the organization's single active or trialing subscription, across every
  page of Stripe results, and answer 400 when there is none and 409 when there are several
  ([#21](https://github.com/juherr/nuxt-saas-starter/pull/21))
- Lower the PostgreSQL pool from 90 to 10 connections per process, leaving room for a second
  instance, migrations and admin sessions
  ([upstream #14][upstream-14])

### Removed

- **Breaking:** the better-auth plugin endpoints `/subscription/cancel`, `/subscription/restore`
  and `/api-key/get`, `/api-key/list`, `/api-key/update`, `/api-key/delete` are disabled, since they
  do not check the organization. Use `/api/stripe/cancel`, `/api/stripe/resume` and the
  organization API key routes instead
  ([#19](https://github.com/juherr/nuxt-saas-starter/pull/19),
  [#23](https://github.com/juherr/nuxt-saas-starter/pull/23))
- The unused `/api/organization/page-data` route; `/api/organization/full-data` returns the same
  data ([#27](https://github.com/juherr/nuxt-saas-starter/pull/27))
- The unused `useCustomFetch` composable
  ([#59](https://github.com/juherr/nuxt-saas-starter/pull/59))

### Fixed

- Every runtime config key can now be set when the server starts (`NUXT_DATABASE_URL`,
  `NUXT_PUBLIC_BASE_URL`, `NUXT_FILE_MANAGER_STORAGE_*`…), not only at build time, and
  `create-admin.ts` reads `DATABASE_URL` like the app
  ([upstream #16][upstream-16],
  [upstream #15][upstream-15])
- `pnpm build` works without a database URL; migrations are applied at build time only when one is
  set
  ([upstream #20][upstream-20])
- `pnpm preview:cf` no longer passes a flag current wrangler rejects
  ([#59](https://github.com/juherr/nuxt-saas-starter/pull/59))
- Switching organization during server rendering keeps the new active organization, including from
  a typed URL or a bookmark, and a refused switch redirects instead of showing the wrong
  organization ([#27](https://github.com/juherr/nuxt-saas-starter/pull/27),
  [#79](https://github.com/juherr/nuxt-saas-starter/pull/79))
- Members holding several roles (such as `owner,admin`) are recognised by billing, API key and
  dashboard checks, and by the member cleanup on subscription expiry
  ([#77](https://github.com/juherr/nuxt-saas-starter/pull/77))
- Subscription period ends are read from the subscription items, so renewal dates in emails,
  scheduled plan changes and seat updates are no longer empty, and the credit balance shows the
  proration credits of the upcoming invoice again
  ([#60](https://github.com/juherr/nuxt-saas-starter/pull/60))
- The forgot-password page calls the endpoint better-auth serves, and unlinking a social account
  works with better-auth 1.7 ([#56](https://github.com/juherr/nuxt-saas-starter/pull/56))
- Admin table filters no longer share one selection between instances
  ([#55](https://github.com/juherr/nuxt-saas-starter/pull/55))
- Deleting a file whose stored copy cannot be removed keeps its record and reports the failure
  ([#76](https://github.com/juherr/nuxt-saas-starter/pull/76))

### Security

- The billing portal requires membership of the organization and only returns to the app's own
  URLs ([upstream #13][upstream-13])
- Cancelling, resuming and upgrading a subscription check that it belongs to the caller's
  organization ([#19](https://github.com/juherr/nuxt-saas-starter/pull/19))
- API keys can only be created, listed and revoked by an owner or admin of their organization,
  listings no longer expose key hashes, and keys are deleted with their organization or their user
  ([#23](https://github.com/juherr/nuxt-saas-starter/pull/23),
  [#56](https://github.com/juherr/nuxt-saas-starter/pull/56))
- During server rendering, the auth client no longer derives its URL from the `Host` header, which
  could send the visitor's session cookie to another origin
  ([#27](https://github.com/juherr/nuxt-saas-starter/pull/27))
- Access logs no longer contain query strings or password reset tokens, and cannot be forged with
  control characters ([#28](https://github.com/juherr/nuxt-saas-starter/pull/28))
- Email verification links are no longer printed to the server log outside development
  ([upstream #14][upstream-14])
- The upload rate limit holds under concurrent requests (atomic with Redis) and refuses uploads
  when its store is down ([#31](https://github.com/juherr/nuxt-saas-starter/pull/31))
- Uploads check their bytes against their declared type, never take a storage path from the client
  filename, stay inside the upload directory even through symbolic links, and are served with
  `nosniff` and an attachment disposition for anything but images
  ([#37](https://github.com/juherr/nuxt-saas-starter/pull/37),
  [#76](https://github.com/juherr/nuxt-saas-starter/pull/76))
- Error responses no longer echo Stripe, database or file system messages, and deleting another
  user's file answers 404 like an unknown file
  ([#76](https://github.com/juherr/nuxt-saas-starter/pull/76),
  [#78](https://github.com/juherr/nuxt-saas-starter/pull/78))

[unreleased]: https://github.com/juherr/nuxt-saas-starter/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/juherr/nuxt-saas-starter/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/juherr/nuxt-saas-starter/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/juherr/nuxt-saas-starter/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/juherr/nuxt-saas-starter/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/juherr/nuxt-saas-starter/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/juherr/nuxt-saas-starter/releases/tag/v0.1.0
[upstream-13]: https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas/pull/13
[upstream-14]: https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas/pull/14
[upstream-15]: https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas/pull/15
[upstream-16]: https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas/pull/16
[upstream-19]: https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas/pull/19
[upstream-20]: https://github.com/HouseOfBetterAuth/nuxt-better-auth-saas/pull/20
