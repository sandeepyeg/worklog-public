# Worklog showcase: seed, screenshots and static page

This folder documents the public Worklog showcase. It uses **fictional demo data
only** and never reads or copies the personal journal. The static showcase is
independent of the private Next.js application.

## Files

- `feature-inventory.md` — verified feature groups, implementation paths, current
  UI/command, verification, screenshot treatment and limitations.
- `screenshot-manifest.json` — captured application revision, base revision, patch/
  file hashes, seed/reference date, routes, viewports, themes, synthetic-content
  disclosure, and original/optimized image hashes.
- `contact-sheet.png` (owner output package) — labelled overview of all nine captures.
- `../../showcase/` — static HTML/CSS/JS page and optimized WebP screenshots. It has
  no framework, no server actions, no telemetry and no external requests.

## Screenshot provenance

- Base Worklog main: `98e2cd2dac48cbd387815089d49d72704fdc3ec8`.
- Captured application revision: `229e15bba655659045939a8f35108f6bf4e52cef` (the
  showcase branch commit containing the captured logo, app/seed code and screenshot
  files). The final application/seed/logo tree is identical in current PR head
  `77fc542` (later commits only changed showcase page copy/CSS and docs).
- Manifest records the base revision, captured application revision, application
  patch SHA-256 (`5f57d2db…`), seed/logo/icon/globals file hashes, and original/
  optimized screenshot hashes. Captures were taken from a working tree committed as
  `229e15b`; no uncommitted application changes remain relative to that commit.

## Isolated showcase database and app

Create a fresh disposable PostgreSQL database and role (example using Docker):

```bash
docker run --rm -d --name worklog-showcase-db \
  -e POSTGRES_USER=worklog_showcase \
  -e POSTGRES_PASSWORD=showcase_demo_local_password \
  -e POSTGRES_DB=worklog_showcase_demo \
  -p 127.0.0.1:55433:5432 postgres:16
```

Both the showcase database and app bind to **loopback only**. Verify with
`docker port worklog-showcase-db` (`127.0.0.1:55433 -> 5432/tcp`) and start the app
with `next start -p 3110 -H 127.0.0.1`. Do not use `-p 55433:5432` (which binds all
interfaces).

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
hides AI controls; seeded reports/drafts are documented stored examples.

Apply migrations and seed (the seed refuses any target other than the exact loopback
database `worklog_showcase_demo`, and requires `WORKLOG_SHOWCASE_SEED=1`):

```bash
set -a; . ./.env.showcase; set +a
pnpm exec drizzle-kit migrate
pnpm exec tsx scripts/test-showcase-seed-guard.ts
pnpm exec tsx --conditions=react-server scripts/seed-showcase.ts
```

The seed is idempotent: it resets only the guarded showcase database and inserts the
same deterministic content, anchored to reference date **2026-12-23** in
`America/Edmonton`. Sign in at `http://127.0.0.1:3110/login` with username `owner`
and the demo password using the existing local password-login form.

## Capturing screenshots

Run the app on a separate loopback port and capture with a normal signed-in browser
session (Playwright/Chromium was used for the committed set):

1. `pnpm build` with the showcase environment, then
   `pnpm exec next start -p 3110 -H 127.0.0.1`.
2. Sign in through `/login` as `owner`; never bypass auth or reuse a real session
   cookie.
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
only the disposable showcase database's `login_limits` rows.

## Local preview of the static page

Serve a parent directory so the page is checked at the intended `/showcase/` path:

```bash
mkdir -p /tmp/worklog-preview/showcase
cp -R showcase/. /tmp/worklog-preview/showcase/
python3 -m http.server 8090 --bind 127.0.0.1 --directory /tmp/worklog-preview
# open http://127.0.0.1:8090/showcase/
```

The page uses relative asset paths, a restrictive CSP meta tag (`connect-src
'none'`), browser-memory sample state only, and native `<dialog>` for the accessible
lightbox.

## Public hostname and routing (inspected 23 Dec 2026; not yet published)

- **Selected public URL:** **`https://worklog.sandeepbuilds.com/showcase/`**.
- Why: `worklog.sandeepbuilds.com` already serves the personal Worklog (proxied
  Cloudflare records; `GET /` → `307 /login`). The owner wants a path on the
  Worklog hostname without "demo" in the name. Only `/showcase/` is routed to the
  separate static origin; the private app keeps `/`, `/login`, `/today`, `/reports`,
  `/settings`, `/api/auth/*`, `/api/mcp`, its database and containers unchanged.
- **Routing safety requirement:** add a more-specific path Public Hostname rule on
  the existing tunnel (`worklog` / `sandeepbuilds.com` / path `showcase` →
  `http://127.0.0.1:8087`) without editing the existing root route to port `8085`.
  Cloudflare forwards the full `/showcase/...` path to the static origin; the
  static server is a dedicated read-only nginx container bound only to
  `127.0.0.1:8087`. Verify rule ordering/precedence before any DNS switch:
  `https://worklog.sandeepbuilds.com/showcase/` must serve the showcase while
  `/login`, `/`, `/today` and `/api/mcp` still reach the private Worklog app.
  If the tunnel/dashboard cannot express or order path rules safely, **do not
  modify the personal hostname route**; use the fallback dedicated hostname
  `worklog-showcase.sandeepbuilds.com` → the same `127.0.0.1:8087` origin (requires
  its own Cloudflare Public Hostname/DNS record; no "demo" in the name).
- **TLS:** Cloudflare terminates public TLS at the edge (existing Universal SSL
  wildcard for `*.sandeepbuilds.com`); tunnel connects to loopback HTTP. No origin
  certificate is needed. No WAF/bot/shared Cloudflare rule changes.
- **Cookie note:** because `/showcase/` shares the hostname, browsers may send the
  private HttpOnly Worklog session cookie with requests to `/showcase/...`; the
  static nginx serves static files only, does not log cookies or echo headers, and
  has no server-side app/auth code. If the owner prefers full origin separation, use
  the fallback hostname instead.

### Staged release package (prepared; not applied)

Owner-facing staged package:
`C:\Users\sjoha\Documents\Codex\2026-12-23\you\work\outputs\worklog-showcase\staged-release\`

- `site/showcase/` — static copy of `showcase/` with checksum manifest.
- `routing/cloudflare-public-hostname.md` — exact tunnel rule, path precedence test,
  DNS/TLS prerequisites and fallback hostname.
- `portfolio/` — staged portfolio branch `content/worklog-showcase-link` adding
  `liveUrl: https://worklog.sandeepbuilds.com/showcase/` to the Worklog card and
  matching tests/README wording; **not merged or deployed**.
- `release-revisions.json` — exact Worklog and portfolio revisions, static artifact
  checksum and rollback references.

### Exact release procedure (when separately authorized)

1. **Confirm revisions:** merge the reviewed Worklog PR; use resulting `main` SHA
   `W`; merge portfolio demo-link PR; use resulting `main` SHA `P`; confirm green
   CI. Do not use feature-branch SHAs as release revisions unless merged trees are
   identical.
2. **Stage static artifact on server:** copy `staged-release/site/showcase/` into a
   new private release directory
   `/home/johaladmin/worklog-showcase-releases/<W>/showcase/` (tar over SSH; never
   write into a live directory). Verify checksums from `release-revisions.json`,
   `chmod -R a+rX`, no dotfiles/private files.
3. **Start dedicated static origin (loopback only):**
   ```bash
   docker run -d --name worklog-showcase --restart unless-stopped \
     -p 127.0.0.1:8087:80 \
     -v /home/johaladmin/worklog-showcase-releases/<W>:/usr/share/nginx/html:ro \
     nginx:alpine
   ```
   Confirm `docker port worklog-showcase` is `127.0.0.1:8087` only; origin checks:
   `curl -fsS http://127.0.0.1:8087/showcase/` and a direct asset request
   `.../showcase/assets/screenshots/01-workspace-desktop.webp`, logo
   `.../showcase/assets/worklog-mark.svg`; confirm no directory listing/private files.
   Preserve nginx image ID and container config for rollback.
4. **Add Cloudflare path routing (the switch):** in Cloudflare Zero Trust → Networks
   → Tunnels → existing tunnel → Public Hostname → Add: subdomain `worklog`, domain
   `sandeepbuilds.com`, path `showcase`, service `http://127.0.0.1:8087` (HTTP).
   Do not edit the existing `worklog.sandeepbuilds.com` root/empty-path route to
   `8085`. Save and immediately verify path precedence (if the dashboard does not
   support path-specific hostnames or orders it below the root rule, delete the new
   rule and stop; use fallback `worklog-showcase.sandeepbuilds.com`).
5. **Public smoke checks:**
   - `https://worklog.sandeepbuilds.com/showcase/` → 200; direct reload, assets and
     screenshot/logo 200; trailing slash works; `/showcase` redirects to
     `/showcase/`; no private files/directory listing.
   - Signed-out desktop 1440px, mobile 390/320px: layout/no overflow, keyboard tabs,
     theme icon toggle, lightbox Escape/focus return, sample tabs/Add/Reset; sample
     interactions make no backend/AI requests.
   - `https://worklog.sandeepbuilds.com/` still 307 → `/login`;
     `https://worklog.sandeepbuilds.com/login` loads private login; `/api/mcp`
     remains independently authenticated (signed-out check not redirected to static
     page); personal Worklog containers/db untouched.
   - `https://sandeepbuilds.com/` portfolio still 200.
6. **Deploy portfolio demo link (after new path is live):** build merged portfolio
   revision `P` in an isolated clean clone using the established portfolio static
   release/rollback procedure (preserve previous artifact/mount, rebuild only
   `sandeep-portfolio` if needed). Verify Worklog card Demo link opens
   `https://worklog.sandeepbuilds.com/showcase/`, Source Code remains correct, other
   cards unchanged. Do not publish the portfolio link before the path is live.

### Rollback (exact)

- **Routing rollback:** delete the `worklog` / path `showcase` Public Hostname rule
  from the existing tunnel (not the root route). Confirm
  `https://worklog.sandeepbuilds.com/showcase/` no longer serves the static showcase
  (returns the private app's normal auth/404 behaviour), while `/` and `/login`
  remain unchanged. If fallback hostname was used, delete its Public Hostname/DNS
  record instead.
- **Static artifact rollback:** if a previous `worklog-showcase` container/release
  exists, `docker rm -f worklog-showcase` and recreate only that container mounting
  the previous release directory; verify origin index/asset checks and public
  direct reload. For first release, stop/remove `worklog-showcase` and retain the
  failed release directory/logs. Never touch `worklog-web-1`, `worklog-worker-1`,
  `worklog-db-1`, volumes, auth, WAF/security rules or other services.
- **Portfolio rollback:** restore previous portfolio artifact/mount if the demo-link
  release fails; only portfolio static service affected.
- **Data:** showcase is static; no database changes. Private Worklog database,
  journal, login and MCP tokens are untouched.
