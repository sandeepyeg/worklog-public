# Worklog

[![CI](https://github.com/sandeepyeg/worklog-public/actions/workflows/ci.yml/badge.svg)](https://github.com/sandeepyeg/worklog-public/actions/workflows/ci.yml)

Worklog is a self-hosted, single-user journal for tracking what you did at work and what comes next. Capture a note in seconds, then find it when you need a standup update, a weekly summary, or examples for a performance review.

[Self-host with Docker Compose](#self-host-with-docker-compose) · [Connect an MCP client](#ai-tool-capture-mcp) · [MIT license](./LICENSE)

- **Capture** notes, meetings, wins, and to-dos from the web app, Telegram, or an MCP client such as Codex.
- **Organize** entries with project tags and due dates, search your history, and export it as Markdown.
- **Draft** daily logs, standups, and reports with optional Gemini integration. AI drafts are editable and your original notes are preserved.

## Showcase

A standalone static product page lives in [`showcase/`](./showcase/) with real application screenshots from a fictional demo week. The verified feature inventory is in [`docs/showcase/feature-inventory.md`](./docs/showcase/feature-inventory.md); seed, privacy and capture details are in [`docs/showcase/README.md`](./docs/showcase/README.md) and [`docs/showcase/screenshot-manifest.json`](./docs/showcase/screenshot-manifest.json). The showcase is prepared for static hosting at `https://worklog.sandeepbuilds.com/showcase/` (not yet published; see `docs/showcase/README.md` for the staged release and path-routing procedure). The private Worklog root, `/login`, app routes, MCP and authentication are unchanged.

## Self-host with Docker Compose

The included Compose file runs the web app, background worker, and PostgreSQL 16. You need Docker with Compose and a Google OAuth web client for sign-in. Telegram and Gemini are optional.

### 1. Get Worklog and configure PostgreSQL

```bash
git clone https://github.com/sandeepyeg/worklog-public.git worklog
cd worklog
cp .env.example .env
```

Create `.env.database` with these values and replace the example password with a strong, URL-safe password.

```dotenv
POSTGRES_DB=worklog
POSTGRES_USER=worklog_app
POSTGRES_PASSWORD=replace-with-a-strong-password
```

### 2. Configure the app

Edit `.env` using the following settings. Keep both environment files private.

| Setting | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `postgres://worklog_app:replace-with-a-strong-password@db:5432/worklog`, using the password from `.env.database` |
| `AUTH_URL` | `http://localhost:8085` for access on the Docker host, or your public HTTPS origin for remote access |
| `AUTH_SECRET` | Generate a value with `openssl rand -base64 32` |
| `AUTH_TRUST_HOST` | Keep the example value of `true` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS` | Your [Google sign-in settings](#google-sign-in) |
| `APP_TIMEZONE` | Your IANA time zone, such as `America/New_York` |

For remote access, point an HTTPS reverse proxy or tunnel on the Docker host at `127.0.0.1:8085`. Use the HTTPS origin for both `AUTH_URL` and Google OAuth. Add [Telegram](#telegram-bot) or [Gemini](#ai-gemini) credentials to `.env` if you want those features.

### 3. Start Worklog

```bash
docker compose up -d --wait db
docker compose build web worker
docker compose run --rm --no-deps worker pnpm db:migrate
docker compose up -d web worker
```

Open the URL you set in `AUTH_URL`, sign in with your allowed Google account, and add your first note in **Today**. To check startup, run `docker compose logs -f web worker`.

## Run locally from source

Use Node 22 and pnpm 10. Install dependencies with `pnpm install --frozen-lockfile`, copy `.env.example` to `.env`, and configure Google sign-in for `http://localhost:3000`. Point `DATABASE_URL` at a reachable PostgreSQL database. See [scripts/db-init.sql](./scripts/db-init.sql) for an example of creating the database and role.

Run `pnpm db:migrate`, then `pnpm dev`. Run `pnpm worker` in a second terminal to enable scheduled jobs and the optional Telegram bot.

## Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/), set up the **OAuth consent screen** (External, Testing mode) and add your Google account as a test user.
2. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Set the authorized JavaScript origin to your `AUTH_URL`, such as `http://localhost:8085` for Docker on your machine.
   - Add `/api/auth/callback/google` to that origin for the authorized redirect URI, such as `http://localhost:8085/api/auth/callback/google`.
3. In `.env`, set `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS`, and `AUTH_SECRET` (`openssl rand -base64 32`).

Only accounts listed in `ALLOWED_EMAILS` can sign in. Removing an email locks it out on its next request.

## Telegram bot

1. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the token into `TELEGRAM_BOT_TOKEN`.
2. Get your numeric user ID from [@userinfobot](https://t.me/userinfobot) and put it in `TELEGRAM_ALLOWED_USER_ID`. The bot ignores everyone else.
3. Start the worker, then open your bot and send `/start`. If the Docker worker is already running, reload its environment with `docker compose up -d --force-recreate worker`.

Using it:

| You send | What happens |
|---|---|
| any text | Saved to today's log (👍 reaction) |
| `mtg: …` / `todo: …` / `win: …` | Tagged as a meeting, action item, or highlight (`mtg` and `todo` also work without the colon) |
| edit a message you sent | The saved note is updated (✍ reaction) |
| `edit: new text` | Replaces your last note, or the note you reply to |
| `/undo` | Removes your last note |
| `/today` | Lists today's notes |
| `/todos` | Open action items, each with ✓ Done · 💤 snooze a week · ✕ drop buttons |
| `todo: … by friday` | Sets a due date (`by tomorrow`, `by eow`, `by eom`, `by next week`, `by oct 15`, `tonight`…): you're nudged that morning, then daily while overdue |
| `… #project` | Tags the note with a project (filter Ask by it; the weekly summary gets a line per project) |
| tap **Shorter** / **More formal** / **For my manager** under a report, or reply to it with any instruction | Rewrites that report or daily log and sends the new version |
| `done` (or `nope`) | Finished for the day: writes and sends the daily log, and skips the evening reminder |
| `off tomorrow` · `off friday` · `off until monday` · `off 3 days` · `back` | Days off: no reminders or standups |

## Capture from anywhere on your phone

The bot accepts anything you share to it as text, so the phone's share sheet works with no setup:

- **iPhone / Android:** select text (or a link) in any app → **Share** → **Telegram** → pick your bot. It's saved to today like any note. Add `#project` or `todo:` first if you like.
- **Forwarding:** forward any Telegram message to the bot to save it.
- **One-tap note (iPhone Shortcuts):** create a Shortcut with **Ask for Input** (text) → **Send Message** (Telegram, recipient: your bot) with the input. Add it to the Home Screen or Action Button; it asks "What did you work on?" and sends it.

## AI (Gemini)

Get a key at [Google AI Studio](https://aistudio.google.com) and set `GEMINI_API_KEY` in `.env`.

**Model fallback chain.** `GEMINI_MODELS` is an ordered list, best first (default: `gemini-3.5-flash,gemini-3.5-flash-lite,gemini-2.5-flash-lite,gemma-4-31b-it`). Each model has its own free-tier quota. If a model is rate limited, overloaded, unavailable, times out, or returns bad JSON, the next one is tried; a rate-limited model is skipped for a minute, and an unavailable one for an hour. A safety block or a rejected API key stops the chain. Gemma models get the JSON schema in the prompt (they don't document strict JSON mode); every reply is validated either way. **Settings → AI usage** shows which models answered and which failed. Check your per-model limits at [AI Studio → Rate limits](https://aistudio.google.com/rate-limit) and reorder or trim the list to taste. Without a key everything else works; AI buttons are hidden and search works without written answers.

- Words in **Settings → Privacy words** are swapped out (and email addresses hidden) before any text is sent, and swapped back in the output.
- Only metadata (purpose, model, sizes, timing, status) is stored in `ai_runs`; never prompts or responses.
- On the free tier Google may use inputs to improve its products. Check your company's AI policy before sending real work notes.

## Web app extras

- **⌘K / Ctrl+K**: command palette (pages, recent days, projects, theme, export, sign out).
- **Shortcuts:** `n` new note · `/` search or ask · `g` then `t`/`h`/`a`/`r`/`s` to go to a page · `?` for the list.
- **Reports → Reviews:** draft a performance review for a quarter, half-year, or any dates.
- **Settings → Export:** a .zip of Markdown files (one per day, every report, action items).
- **Settings → AI usage:** requests per day, failures, and average time (metadata only).

## Schedule (worker)

`pnpm worker` runs the bot and a once-a-minute scheduler, using the times in **Settings**:

| Job | When |
|---|---|
| Evening reminder | Reminder time, on workdays |
| Morning standup + action item nudge | Standup time, on workdays |
| Weekly summary | Chosen weekday and time |
| Monthly wins | Last day of the month |

Workdays skip weekends (optional) and days off. If the worker was down, a missed job still runs when it starts again within its catch-up window. Unfinished job claims expire after two hours; completed runs stay completed. Report retries reuse drafts generated since the scheduled time. A crash immediately after Telegram accepts a message can still cause a duplicate on retry.

Ask understands today, yesterday, this/last week, this/last month, and ISO dates or ranges such as `2026-09-01 to 2026-09-30`. It reads raw notes as well as full matching daily logs, including days without an AI draft. Large histories are supplied as a bounded selection, with instructions to avoid claiming exhaustive totals.

## Local testing

`scripts/simulate.ts` exercises the services and bot handlers with fake Telegram and Gemini replies. It requires `SIMULATION_DATABASE_URL` pointing to a disposable database named `worklog_simulation`, and resets only that database. Run it with `pnpm exec tsx --conditions=react-server scripts/simulate.ts`.

`scripts/check-ai-history.ts` uses real Gemini calls over messy synthetic notes dated June–October 2026. It also requires a disposable `worklog_simulation` database (through `DATABASE_URL`), plus Gemini credentials. It checks a corrected daily draft, historical facts, project/date filtering, citations, and an unknown-work question. Run it with `pnpm exec tsx --conditions=react-server scripts/check-ai-history.ts` after migrating that disposable database. It never targets the regular `worklog` database.

Manual samples in the local app carry `#manualtest`; their initial record IDs are in the ignored `.worklog-manualtest.json` so cleanup can preserve real notes.

## Continuous integration and verification

GitHub Actions runs on pull requests and pushes to `main`: `.github/workflows/ci.yml` uses the Node version from `.nvmrc`, the pnpm version pinned in `packageManager`, a frozen lockfile and a disposable PostgreSQL 16 service. It runs `pnpm lint`, `pnpm typecheck`, `pnpm build`, the stdio MCP suite and the HTTP MCP suite, with the two MCP scripts pointed at separate disposable databases (`worklog_mcp_test` and `worklog_mcp_http_test`). No real OAuth, Telegram or Gemini credentials and no worker/scheduler are used.

To reproduce the checks locally, start a disposable PostgreSQL 16 instance and create those two databases, then run:

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
# Supply synthetic AUTH_* values and a disposable DATABASE_URL for the build:
pnpm build
DATABASE_URL=postgres://USER:PASSWORD@127.0.0.1:5432/worklog_mcp_test pnpm mcp:test
DATABASE_URL=postgres://USER:PASSWORD@127.0.0.1:5432/worklog_mcp_http_test \
  pnpm exec tsx --conditions=react-server scripts/test-mcp-http.ts
```

Each MCP command needs its own `DATABASE_URL`; both scripts refuse to run against any database whose name does not match the disposable test name. The stdio script sets its own `AUTH_URL` and `APP_TIMEZONE`, and the HTTP script generates synthetic auth settings. For `pnpm build`, set synthetic `AUTH_URL`, `AUTH_SECRET` (at least 32 characters), `AUTH_TRUST_HOST`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS` and `APP_TIMEZONE` if your environment does not already provide them. Never point these commands at your real journal database.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Web app (dev) |
| `pnpm worker` | Bot + scheduler (dev, auto-reload) |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | Code quality |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:studio` | Database |
| `pnpm db:check` | Check the database connection (Postgres version + table count) |

### Using the daily log on the web

Open Today and type naturally into the box at the top. Choose **Polish with AI**, review or edit the preview in that same box, then **Approve & save**. The saved item appears in the list below and the box clears for your next thought. **Back to original** restores your rough text; **Save as is** skips AI. Nothing is saved until you approve or choose Save as is.

Notes, meetings, wins, to-dos, and daily summaries share one compact list. Use the filter buttons above it, and click an item to open its full text and options in a modal. AI can recognize a note that is mainly a future task as a to-do; explicit `todo:`, `mtg:`, and `win:` prefixes still work. The composer stays visible while you scroll, and original wording is retained separately from approved AI text. Pick a past date in the top bar to use the same capture flow for that day. Existing daily summaries and Telegram’s daily summaries are still available in the list.

The top-right calendar switches the workspace to any past day; Today returns to the current day. Type questions in the same capture box and click Ask your log to see answers and matching notes in a results-only modal. Settings groups preferences into tabs; switch tabs without losing unsaved schedule or writing edits. All pages use the available content width, with titles in the shared top bar.

Days off is prefilled locally with a broad Canadian employer calendar for 2026–2027. Optional holidays and observed dates may differ at your workplace; remove any you don’t get and add personal days manually. The repeatable seed command is `pnpm exec tsx --conditions=react-server --env-file=.env scripts/seed-holidays.ts`; it preserves existing dates and reasons.

Reports uses type and period filters above a compact list. Open a row to read, copy, download, or rewrite the full report. New report opens a focused generation dialog; performance reviews also support preset periods and custom dates.

## Owner username/password login

For a fresh database, the login page supports the seeded `owner` account and the existing allowed Google accounts. There is no registration or password-reset endpoint. The local account is linked to the existing allowed owner, so both methods open the same work log.

Passwords use a salted scrypt hash (N=131072, r=8, p=1). Local login accepts at most five attempts per client and twenty total attempts per fifteen minutes; counters persist in Postgres across restarts. Password verification is serialized across web containers to bound memory/CPU use. Sessions use random tokens in HttpOnly, Secure, SameSite cookies and expire after eight hours of inactivity. Provisioning or rotating the owner password revokes the owner's previous sessions.

After migrating the database, provision or rotate the account without putting a password in source, command arguments, or shell history:

```bash
read -rs -p 'Owner password: ' worklog_login_password
printf '%s' "$worklog_login_password" | docker compose run --rm -T --no-deps worker pnpm exec tsx --conditions=react-server scripts/seed-login.ts
unset worklog_login_password
```

The owner must have signed in with an allowed Google account at least once before provisioning. Use a long, unique password. The origin must stay bound to loopback behind the Cloudflare tunnel; only Cloudflare's overwritten `CF-Connecting-IP` header is used for client throttling. Username/password requests require the exact `AUTH_URL` origin, and all existing protected actions still require a valid session.

Authentication integration checks run only against the disposable `worklog_auth_test` database: `pnpm exec tsx --conditions=react-server scripts/test-password-login.ts` with that database's `DATABASE_URL`. Never point the checks at the live database.

## AI-tool capture (MCP)

Connect once, then ask Codex: **“Log what we accomplished in Worklog under #worklog, including testing and remaining blockers.”** The `worklog` MCP server supports capture, finding entries, editing entries, deletion, and to-do management. It saves only when asked, returns the saved day's link, and uses the ordinary entry/tag/to-do/report pipeline. The submitting AI writes the summary; capture makes no Gemini call. Read tools share the requested journal entries with the connected AI. Use them only when you want that tool to access the relevant history. No content is sent to Gemini by these MCP tools.

The tool accepts `request_id` (a fresh UUID, reused unchanged for retries), `text`, `client` (e.g. `Codex`), optional `projects` (without `#`), `kind` (`note`, `meeting`, `win`, or `todo`), `log_date` (past date only; omit for today), and `source_url`. Only an explicit `kind: "todo"` creates a reminder. Capture preserves the submitted wording, appends project hashtags, and stores source attribution separately. Reusing a request ID with different arguments is rejected. Retries survive restarts and preserve later user edits. Deleting an entry also removes its retry identity; retrying that old request after deletion can recreate it, so use a fresh UUID for each new capture.

### Remote HTTPS on the existing Worklog domain (recommended)

A Worklog deployment serves MCP at `/api/mcp` on its HTTPS origin. Replace `worklog.example.com` below with your deployment hostname.

1. Sign in to Worklog and open **Settings → Connections**.
2. Name a connection, e.g. **Office Codex**. Select **Full Worklog access** for all journal, task, report, search, and preference tools, or **Add entries only** for capture without reading/editing/deleting history.
3. Create a token. It is shown once; copy it or choose **Copy Codex configuration**.
4. On the office machine, add the URL in Codex's MCP settings with the header `Authorization: Bearer YOUR_TOKEN`. Alternatively, paste the copied block into your **personal** `~/.codex/config.toml` (Windows: `%USERPROFILE%\.codex\config.toml`). Replace any existing `[mcp_servers.worklog]` block rather than duplicating it:

```toml
[mcp_servers.worklog]
url = "https://worklog.example.com/api/mcp"
http_headers = { Authorization = "Bearer YOUR_TOKEN" }
tool_timeout_sec = 180
```

Restart Codex and use a new chat: **“Log what we accomplished under #worklog”** or **“Show my open to-dos”** (full-access token). Store the token only in personal client configuration, never a project repository or chat. If you prefer environment-based credentials, configure `bearer_token_env_var = "WORKLOG_MCP_TOKEN"` instead of `http_headers`, and ensure that environment variable is available to the Codex process.

Create a separate token for each device/tool. Revoke it from Settings to block the next request, including requests from already-connected clients. Tokens contain 256 random bits; only their SHA-256 hashes are stored. Each request checks the token, owner email allowlist, and persistent per-token quota (300 requests per 15 minutes). The endpoint rejects foreign origins, unexpected hosts, and bodies over 256 KiB, never accepts browser cookies as API credentials, and never redirects MCP clients to the login page. The rest of the website continues to require its normal session. HTTP transport is stateless, so capture retry IDs remain important across reconnects.

To test locally, set `DATABASE_URL` to a disposable **`worklog_mcp_http_test`** database and run `pnpm exec tsx --conditions=react-server scripts/test-mcp-http.ts`. This uses the official HTTP client and checks authentication, full/capture-only tools, hashing, allowlist/ownership, immediate revocation, retries, data operations, malformed/oversized requests, origin/host restrictions, and rate limits. It refuses to use the real journal database.

### On the same computer as the database

1. Run `pnpm install --frozen-lockfile` and `pnpm db:migrate` with your normal `.env`.
2. Run `pnpm mcp:connect`.
3. Restart Codex or start a new chat, and check that `worklog` / `add_entry` is available.

The registered command uses absolute Node/launcher paths, works from any project, and loads `.env` from this checkout. `pnpm mcp` is available for manual debugging; register the quiet `scripts/run-mcp.mjs` launcher with clients, since package-manager script banners can interfere with stdio. Other local MCP clients can use the same Node command and launcher path from `codex mcp get worklog`. Enable read/write-tool permissions according to your preference in each client. Editing and deletion carry destructive tool annotations.

### Remote server over SSH + Docker

SSH carries MCP stdio and keeps database credentials on the server. Each connected client starts a temporary container on the existing `worklog_default` Docker network. The container runs as a non-root user, has a read-only filesystem, no published ports, and receives database/URL/timezone settings and optional Gemini credentials for the AI-generation tools. Disconnecting removes it.

On the server, in the deployed Worklog directory (whose Compose project is named `worklog`):

```bash
docker build -f Dockerfile.mcp -t worklog-mcp:latest .
docker run --rm --network none --user "$(id -u):$(id -g)" \
  -v "$PWD:/config" worklog-mcp:latest \
  node --conditions=react-server scripts/prepare-mcp-env.mjs /config
docker run --rm --network worklog_default --env-file .env.mcp \
  worklog-mcp:latest pnpm db:migrate
```

Rebuild/restart the existing web service to display MCP attribution and source links. Do not replace existing deployment-specific Compose/Docker configuration. The schema migration is additive; back up the database before applying it.

On your client, substitute your SSH alias and the server checkout path:

```bash
pnpm mcp:connect --ssh worklog-server --remote-path /path/to/worklog
```

The client needs working noninteractive SSH to that alias; the server needs Docker access and the built image. If database credentials or the web URL change, rerun the prepare command on the server. To disconnect Codex, run `codex mcp remove worklog`; to disable all SSH MCP clients, remove the server's `.env.mcp` and stop their running containers. Remote clients can instead use the HTTPS endpoint described above.

### Verification

`pnpm lint` and `pnpm typecheck` cover the implementation. For protocol/persistence checks, set `DATABASE_URL` to a **disposable database named `worklog_mcp_test`**, then run `pnpm mcp:test`. The test applies migrations, resets only that database's capture tables, and uses the real stdio launcher and official MCP client. It checks discovery, persistence, provenance, timezone, retry concurrency/conflicts, restart recovery, user edits, invalid inputs, future dates, explicit to-dos, export, and safe database errors. Never point this test at your real journal.

Available MCP tools (35):

| Area | Tools |
|---|---|
| Overview and last activity | `get_overview`, `get_last_entry` |
| Notes, meetings, achievements, to-dos | `add_entry`, `get_entry`, `list_entries`, `update_entry`, `delete_entry` |
| Tasks | `list_todos`, `edit_todo`, `update_todo` (done, snooze, drop, reopen) |
| Projects and search | `list_projects`, `search`, `ask_log` |
| Daily summaries | `list_daily_logs`, `get_daily_log`, `save_daily_log`, `generate_daily_log`, `approve_daily_log`, `delete_daily_log` |
| Standups, weekly/monthly reports, reviews | `list_reports`, `get_report`, `save_report`, `generate_report`, `delete_report` |
| AI rewrites | `rewrite_content` for a daily summary or report |
| Schedule and writing preferences | `get_settings`, `update_settings` |
| Holidays and days off | `list_days_off`, `add_days_off`, `remove_day_off` |
| Privacy replacements | `list_privacy_terms`, `save_privacy_term`, `delete_privacy_term` |
| Usage and export | `get_ai_usage`, `get_export_link` |

`get_last_entry` returns when an entry was actually saved (UTC plus the journal's local date/time), separately from the day it was filed under. It covers all capture sources and returns null for an empty journal; editing an older note is not a new capture. It does not return the note body.

`list_entries` defaults to today; use `all_dates: true` and pagination for all history, or an explicit date range up to 31 days. Entry/report/daily-summary lists return bounded previews by default; request full content or use the individual `get_*` tools. Do not interpret a page or bounded search as an exhaustive history.

`update_entry` accepts partial text/kind/date/approved-rewrite changes. Original capture attribution stays intact. A text change clears the old approved rewrite unless a replacement is supplied; changing only metadata preserves approved text and task deadlines. `edit_todo` supports an explicit due date/reminder timestamp (or null to clear) and keeps linked note wording in sync. Reopening resets a closed task's reminders and nudge count.

Manual `save_daily_log` and `save_report` calls let the connected AI save user-approved Markdown without Gemini. Generating or rewriting calls the existing Gemini/privacy services and never overwrites raw entries. Protected daily summaries require an explicit overwrite flag. A report with missing/stale daily drafts returns `needs_daily_logs` and the affected dates; the AI should generate those drafts individually and retry. This avoids packing many AI calls into one HTTP request. The copied configuration allows 180 seconds per tool for generation. Full access can also manage schedules, days off, and privacy words, only when requested; add-only credentials still expose just `add_entry`.

The export tool returns the existing browser-authenticated Markdown ZIP download link. Gemini keys and authentication secrets are never returned by the tools. Privacy terms intentionally reveal the configured real words to the connected AI when you ask it to inspect/manage those rules.

`scripts/test-mcp-full.ts` exercises all 35 tools through the official client, including manual/AI summaries and reports, historical browsing, partial edits, deadline consistency, last-save versus backdated days, preferences/privacy, and add-only restrictions. It requires a disposable `worklog_mcp_full_test` database; external AI responses are mocked and privacy redaction is checked. Run `pnpm exec tsx --conditions=react-server scripts/test-mcp-full.ts` with that database's `DATABASE_URL`.

Examples: “Save this as an achievement under #worklog”, “Add a to-do to prepare the release checklist by Friday”, “Show today's entries”, “Change that note to say we shipped on Tuesday”, and “Mark the release checklist done”, “When did I last log work?”, “Show all my monthly reports”, and “Move the evening reminder to 6 pm”. Entry IDs and to-do IDs are different; the tools tell the AI which to use. Read and write operations use the existing single-user database permissions through your local process or trusted SSH account.

Reports shows ten reports per page, with Previous/Next controls and type/period filters applied before pagination. Page and filter state live in the URL, so refresh and browser navigation preserve them. Older reports remain accessible beyond the previous 90-report cap, and a newly generated report opens even if its period is on a different page.

## License

Worklog is released under the [MIT license](./LICENSE). See [plan.md](./plan.md) for project milestones.
