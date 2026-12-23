# Worklog showcase: seed, screenshots and static page

This folder documents the public Worklog showcase. It uses **fictional demo data
only** and never reads or copies the personal journal.

## Files

- `feature-inventory.md` — verified feature groups, implementation paths, current
  UI/command, verification, screenshot treatment and limitations.
- `screenshot-manifest.json` — source revision, seed/reference date, routes,
  viewports, themes, synthetic content note, and original/optimized hashes.
- `contact-sheet.png` (owner output package) — labelled overview of all nine captures.
- `../../showcase/` — static HTML/CSS/JS page and optimized WebP screenshots. It has
  no framework, no server actions, no telemetry and no external requests.

## Isolated showcase database and app

Create a fresh disposable PostgreSQL database and role (example using Docker):

```bash
docker run --rm -d --name worklog-showcase-db \
  -e POSTGRES_USER=worklog_showcase \
  -e POSTGRES_PASSWORD=showcase_demo_local_password \
  -e POSTGRES_DB=worklog_showcase_demo \
  -p 55433:5432 postgres:16
```

Create a private `.env.showcase` (ignored by Git) with synthetic values. Never copy
the real `.env` or production credentials. Required keys:

```dotenv
NODE_ENV=production
APP_TIMEZONE=America/Edmonton
AUTH_URL=http://127.0.0.1:3110
AUTH_SECRET=<generate a fresh random value, at least 32 characters>
AUTH_TRUST_HOST=true
AUTH_GOOGLE_ID=showcase-placeholder-id
AUTH_GOOGLE_SECRET=showcase-placeholder-secret
ALLOWED_EMAILS=alex@example.invalid
DATABASE_URL=postgres://worklog_showcase:showcase_demo_local_password@127.0.0.1:55433/worklog_showcase_demo
WORKLOG_SHOWCASE_PASSWORD=<demo-only password for username owner>
WORKLOG_SHOWCASE_SEED=1
```

Do not set `GEMINI_API_KEY`, Telegram settings or real OAuth credentials. The app
will hide AI controls; the seeded reports/drafts are clearly stored examples.

Apply migrations and seed (the seed refuses any target other than the exact loopback
database `worklog_showcase_demo`, and requires `WORKLOG_SHOWCASE_SEED=1`):

```bash
set -a; . ./.env.showcase; set +a
pnpm exec drizzle-kit migrate
pnpm exec tsx scripts/test-showcase-seed-guard.ts
pnpm exec tsx --conditions=react-server scripts/seed-showcase.ts
```

The seed is idempotent: it resets only the guarded demo database and inserts the same
deterministic content, anchored to reference date **2026-12-23** in
`America/Edmonton`. Sign in at `http://127.0.0.1:3110/login` with username `owner`
and the demo password using the existing local password-login form.

## Capturing screenshots

Run the app on a separate port and capture with a normal signed-in browser session
(Playwright/Chromium was used for the committed set):

1. `pnpm build` with the showcase environment, then `pnpm exec next start -p 3110 -H 127.0.0.1`.
2. Sign in through `/login` as `owner`; never bypass auth or reuse a real session cookie.
3. Capture at light theme, desktop `1440x1120` (DPR 1) and mobile `390x844` (DPR 2).
4. Routes: `/today?date=2026-12-23`, entry dialog on `/today?date=2026-12-17`,
   `/reports`, weekly report dialog, `/settings` Schedule/Privacy/Connections tabs.
5. Store lossless PNG originals, then create optimized WebP copies in
   `showcase/assets/screenshots/`. Keep the page hero eager and gallery images lazy
   with explicit width/height and alt text.
6. Inspect every capture for clipping, personal information, tokens or configuration
   before publishing.

Note: local password login has a rate limit (5 attempts per client / 20 total per 15
minutes) that persists in `login_limits`. For repeated demo captures you may clear
only the disposable demo database's `login_limits` rows.

## Local preview of the static page

Serve a parent directory so the page is checked at the intended `/worklog/` subpath:

```bash
mkdir -p /tmp/worklog-preview/worklog
cp -R showcase/. /tmp/worklog-preview/worklog/
python3 -m http.server 8090 --bind 127.0.0.1 --directory /tmp/worklog-preview
# open http://127.0.0.1:8090/worklog/
```

The page uses relative asset paths, a strict restrictive CSP meta tag (no network
connections), browser-memory sample state only, and native `<dialog>` for the
accessible screenshot lightbox.

## Publication outline (not yet deployed)

The eventual public destination is `https://sandeepbuilds.com/worklog/` on the
portfolio static host. When a release is authorized:

1. Build/stage a new combined portfolio release artifact that contains both the
   current portfolio and this `showcase/` directory served at `/worklog/`; preserve
   both source revisions and checksums. Do not write into the live artifact directory.
2. Keep the private Worklog hostname, authentication and containers untouched.
3. Point the static host/container at the new release directory, verify `/` and
   `/worklog/` (including direct reload and screenshot assets), then update the
   portfolio Worklog card's demo link to `https://sandeepbuilds.com/worklog/`.
4. Roll back by restoring the previous static artifact/mount if smoke checks fail.
