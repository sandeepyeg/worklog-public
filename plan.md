# Worklog — Project Plan

A private, self-hosted daily work log for one person. You send quick, messy notes (mostly through Telegram), and AI turns them into a clean daily log, a morning standup, and weekly/monthly summaries. A web app on your own domain lets you read, search, edit, and copy everything.

Guiding principle: **the least possible effort for the user.** About 30 seconds a day. If a feature adds daily work for the user, it does not ship.

---

## 1. Goals and non-goals

**Goals**
- One quick reply a day is enough to keep a complete log.
- Notes can be added anytime (meeting notes, quick wins) without opening an app.
- Standups, weekly reports, and monthly wins are generated automatically.
- Beautiful, fast, mobile-friendly UI.
- Secure by default: single user, nothing exposed except through Cloudflare Tunnel.

**Non-goals (for v1)**
- No integrations with company systems (Git hosting, Jira, calendar). Work data stays under the user's control.
- No team or manager views. Single user only.
- No native mobile app. Telegram + installable web app (PWA) cover mobile.

---

## 2. How it works (daily flow)

1. **Anytime during the day** — user messages the Telegram bot: `mtg w product: launch moved to 15th, i own release checklist`. Saved as a raw entry.
2. **Evening reminder** (default 17:30 local time) — bot shows what it has so far and asks: "Anything else?"
3. **User replies** with a messy summary or "nope".
4. **AI summary** — Gemini rewrites all of today's entries into a clean daily log (Done / Meetings / Blockers / Action items). Saved as a draft.
5. **Morning standup** (default 09:30) — generated from yesterday's log and sent to Telegram, ready to copy.
6. **Friday** — weekly summary generated and sent.
7. **Month end** — monthly wins summary generated.

Raw entries are never overwritten. AI output is always a separate, editable draft.

---

## 3. Features

### v1 (must have)
| Feature | Plain English | Example |
|---|---|---|
| Quick capture (bot) | Send any message to the bot and it's saved to today | "fixed login bug, token expiry" |
| Entry tags | Optional prefix to classify a note | `mtg:` meeting, `todo:` action item, `win:` highlight |
| Evening reminder | Bot asks once a day, showing what it already has | 17:30 "Here's today so far. Anything else?" |
| AI daily log | Clean, structured rewrite of the day | Done / Meetings / Blockers / Action items |
| Morning standup | Yesterday / Today / Blockers, sent before standup | 09:30 message, one tap to copy |
| Weekly summary | Friday roll-up of the week | Manager-ready paragraph + bullets |
| Monthly wins | Biggest achievements of the month | Performance review material |
| Ask your log | Natural-language questions over past entries | "when did I fix the payment retry bug?" |
| Action item reminders | Items you own get a follow-up nudge | "Reminder: release checklist (from Tue)" |
| Quick corrections | Fix an entry from the bot | Edit the Telegram message, `edit: meeting was with design`, or `/undo` |
| Skip days | No reminders on weekends/leave | "off tomorrow", "off until Monday" |
| Privacy filter | Swap sensitive words before sending to AI | "Acme Corp" → "Client A" |
| Web app | Read, search, edit, copy, download | Open `log.yourdomain.com` |

### Later (v2 ideas)
- Regenerate with style buttons everywhere ("shorter", "more formal", "for my manager").
- Export to Markdown/PDF.
- Optional local Git commit-message capture (only if allowed by work policy).
- Streaks and simple stats (days logged, meetings per week).

---

## 4. Architecture

```
            Telegram  ─────────────┐
                                   ▼
Browser ─► Cloudflare ─► cloudflared ─► web (Next.js)      worker (bot + scheduler)
           (TLS, DDoS)   (tunnel)        │                      │
                                         └────────┬─────────────┘
                                                  ▼
                                          Postgres (existing Docker container)
                                                  │
                                   Gemini API ◄───┘ (via privacy filter)
```

- **web** — Next.js app: UI, API routes (server actions), Google sign-in.
- **worker** — long-running Node process in the same codebase: Telegram bot (long polling) and scheduled jobs. Kept separate from the web process because a bot and cron jobs should not live inside request handlers.
- **Postgres** — the user's existing Docker container, reached over an internal Docker network only.
- **cloudflared** — Cloudflare Tunnel container. Only the web service is exposed; the worker and database are never exposed.

---

## 5. Tech stack

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript | One language for web, worker, and scripts |
| Web framework | Next.js (App Router, `src/` dir) | UI + backend in one project |
| UI | shadcn/ui + Tailwind CSS + Lucide icons | Polished components, easy theming |
| Theme | next-themes | Dark/light following system |
| Toasts | Sonner (via shadcn) | "Saved", "Copied" feedback |
| Command palette | cmdk (via shadcn `command`) | Ctrl/⌘+K navigation |
| Database | PostgreSQL (existing) | Already running |
| ORM / migrations | Drizzle ORM + drizzle-kit, `postgres` driver | Typed, lightweight, SQL-first |
| Auth | Auth.js (next-auth v5) + Google provider + Drizzle adapter | "Sign in with Google" on our own login page |
| Bot | grammY | Simple, typed Telegram bot library |
| Scheduling | node-cron (in worker) | Reminders, standups, reports |
| AI | Gemini via `@google/genai`, with a model fallback chain (`GEMINI_MODELS`) | Free tier to start; spreads load across per-model quotas |
| MCP | `@modelcontextprotocol/sdk` | Official protocol server and integration-test client; approved by owner |
| Validation | Zod | Validate every input (web + bot + AI JSON) |
| Dates | date-fns | Time-zone-aware day boundaries |
| Package manager | pnpm | Fast, strict |
| Deployment | Docker Compose (web, worker, cloudflared) | One command to run everything |

---

## 6. Data model (Postgres)

- **Auth.js tables** — `users`, `accounts`, `sessions`, `verification_tokens`.
- **entries** — `id`, `created_at`, `log_date` (local date), `source` (telegram | web; `voice` exists in the enum but is unused), `kind` (note | meeting | todo | win), `raw_text`, `edited_at`, `telegram_message_id`, `tags` (#projects, GIN-indexed). A `todo` entry also creates an **action_items** row.
- **daily_logs** — `log_date` (unique), `content_md`, `status` (draft | approved), `model`, `generated_at`, `entry_ids_used`.
- **reports** — `type` (standup | weekly | monthly), `period_start`, `period_end`, `content_md`, `status`, `generated_at`.
- **action_items** — `id`, `text`, `source_entry_id`, `due_date` (parsed from "by friday" etc.), `remind_at`, `done_at`, `dropped_at`, `nudge_count`.
- **skip_days** — `date`, `reason`.
- **privacy_terms** — `term`, `replacement`.
- **settings** — single row: time zone, reminder/standup times, weekly/monthly schedule, writing style, output language.
- **ai_runs** — `id`, `purpose`, `model`, `input_chars`, `output_chars`, `duration_ms`, `status`, `error_code`, `created_at` (no prompt/response text stored here).
- **telegram_messages** — `message_id`, `kind` (report | daily_log), `ref`: which bot message holds which report, so a reply or style button rewrites the right one.
- **job_runs** — `job`, `run_key` (primary key together), `created_at`, `lease_token`, `completed_at`. The scheduler leases unfinished runs for two hours and preserves completed runs across restarts. Report retries reuse already-generated drafts; delivery can still duplicate if the worker crashes immediately after Telegram accepts a message.

Full-text search: a generated `tsvector` column + GIN index on `entries.raw_text` and `daily_logs.content_md`.

---

## 7. Security

**Access**
- Google sign-in via Auth.js with a strict email allowlist (`ALLOWED_EMAILS`). Any other Google account gets "Access denied".
- Database sessions (revocable), short lifetime (e.g. 7 days), secure/HTTP-only/SameSite cookies.
- `AUTH_TRUST_HOST=true` only because the app runs behind Cloudflare; the public URL is fixed in `AUTH_URL`.
- Optional extra outer lock: Cloudflare Access in front of the domain.

**Network**
- No open router ports: Cloudflare Tunnel connects outward.
- Postgres has no published port for this app; web/worker join its Docker network.
- Only the web service is routed through the tunnel.

**Database**
- Dedicated database `worklog` and role `worklog_app` (not the admin user), no access to other databases.
- Encrypted nightly `pg_dump` backups copied off the server; restore tested once.

**Bot**
- Replies only to `TELEGRAM_ALLOWED_USER_ID`; all other users are ignored silently.
- Long polling (no public webhook endpoint).

**App**
- Zod validation on every input; AI responses parsed and validated as JSON.
- Security headers (CSP, HSTS, X-Frame-Options, Referrer-Policy) in `next.config.ts`.
- Rate limiting on auth and AI endpoints.
- Server-only modules (`server-only`) for DB, AI, and secrets.
- Logs never contain note text, tokens, or keys.

**AI / privacy**
- Privacy filter replaces listed terms before any text leaves the server.
- Gemini free tier may use inputs to improve Google products: never send confidential work data on the free tier. Check company AI policy.

**Supply chain**
- Lockfile committed; Renovate/Dependabot for updates; `pnpm audit` in CI.
- Secrets only in `.env` (never committed); `.env.example` documents them.

---

## 8. UI / UX

- **Pages**: Today, History (calendar), Ask, Reports, Settings, Login.
- **Today**: a persistent capture box: type → Polish with AI → edit the preview in the same box → Approve & save. One compact list below contains notes, meetings, wins, to-dos, and daily summaries, with filter buttons and full-detail modals. History days use the same flow.
- **History**: compact day list with text previews; quick date presets, a calendar range picker, and project filters above the results. Click a day to read or edit it.
- **Ask**: one search box; results show the answer plus links to source days.
- **Reports**: compact list with type/period filters, full reports in detail modals, and a focused New report dialog for standups, weekly summaries, monthly wins, and reviews. Copy, download, and rewrite are in the report modal.
- **Settings**: tabs for Schedule, Writing, Days off, Privacy, AI usage, and Data. Unsaved writing/schedule edits survive switching tabs.
- Dark/light mode, responsive layout, installable PWA.
- ⌘/Ctrl+K command palette; keyboard shortcuts (`n` new note, `/` search).
- Loading skeletons, friendly empty states, Sonner toasts, optimistic updates.
- Accessibility: keyboard navigable, visible focus, proper labels, good contrast.

---

## 9. Project structure (target)

```
worklog/
├─ plan.md                 ← this file
├─ AGENTS.md / CLAUDE.md   ← instructions for AI coding assistants
├─ .env.example
├─ docker-compose.yml      (Phase 5)
├─ drizzle.config.ts
├─ scripts/
│  ├─ setup.sh             one-time local setup
│  └─ db-init.sql          creates database + app role
└─ src/
   ├─ app/                 Next.js routes (UI + API)
   │  ├─ (app)/today, history, ask, reports, settings
   │  ├─ login/
   │  └─ api/auth/[...nextauth]/
   ├─ components/          app components (+ components/ui from shadcn)
   ├─ db/                  schema.ts, client.ts, migrations/
   ├─ lib/                 shared utils (dates, validation, privacy filter)
   ├─ server/
   │  ├─ ai/               Gemini client + prompts
   │  ├─ services/         entries, logs, reports, action items
   │  └─ auth.ts           Auth.js config
   └─ worker/
      ├─ index.ts          worker entry
      ├─ bot/              grammY bot + handlers
      └─ jobs/             scheduled jobs
```

---

## 10. Milestones

- [x] **Phase 0 — Setup**: repo, plan, agent files, setup script.
- [x] **Phase 1 — Foundation**: env validation, Drizzle schema + migrations, DB connection to existing Postgres, app shell layout with shadcn, dark mode.
- [x] **Phase 2 — Auth**: Google OAuth client, Auth.js with allowlist, login page, protected routes.
- [x] **Phase 3 — Capture**: entries service, Today page, Telegram bot capture + tags + corrections. (Voice notes dropped from v1.)
- [x] **Phase 4 — AI**: Gemini client, privacy filter, daily log generation, drafts with approve/regenerate.
- [x] **Phase 5 — Automation**: worker scheduler, evening reminder, morning standup, weekly/monthly reports, action item reminders, skip days.
- [x] **Phase 6 — Explore**: History calendar, full-text search, Ask your log, Reports page, copy/download.
- [ ] **Phase 7 — Deploy**: Dockerfiles, docker-compose (web, worker, cloudflared), security headers, rate limits, backups, PWA.
- [x] **Phase 8 — Polish**: command palette, shortcuts, empty states, accessibility pass.

Each phase ends with a working, committed state.

> **Verification:** Local simulations cover capture, corrections, privacy, AI fallback/errors, drafts, reports, Ask, action items, scheduler recovery, and export. Authenticated HTTP page rendering and access restrictions passed against a disposable database. Real Gemini generation and four historical questions passed using messy synthetic notes from June–October, including corrected dates and source citations. The bot is running locally; Google sign-in and hands-on Telegram capture remain for the user's manual pass.

---

### v1.1 additions (done)

- [x] Due dates in to-dos ("by friday", "by eow", "by oct 15"…), nudged on the due morning then daily while overdue.
- [x] Nudge buttons: ✓ Done · 💤 snooze a week · ✕ drop; "Still relevant?" after 3 nudges. Same actions on the web.
- [x] #projects from hashtags: filter History and Ask; "By project" lines in the weekly summary.
- [x] Performance review drafts for any period (Reports → Reviews).
- [x] Rewrite from Telegram (style buttons or reply with an instruction) and from the web (Rewrite menu).
- [x] Export everything as a .zip of Markdown files.
- [x] AI usage panel (from `ai_runs` metadata).
- [x] Share-to-bot instructions for phones (README).
- [x] Gemini model fallback chain (`GEMINI_MODELS`) with cooldowns, Gemma support, and per-model usage.

---

### Daily workflow simplification (done)

- [x] Persistent chat-style capture box with AI preview and approval before saving; originals retained separately from approved rewrites. A unified list below has filters, to-do controls, and detail modals. Natural-language AI captures can become to-dos without a manual prefix; approved content is searchable and exported.

- [x] A single Worklog workspace uses a top-bar date picker and Today button to browse and edit past days. History links redirect to the selected day. Questions use the same capture box, with answers and matching notes in a results-only modal. Capture actions use matching icon buttons with explanatory tooltips; Settings groups its cards into accessible tabs with drafts preserved across switches.

- [x] Page titles/descriptions live in the shared top bar; all pages use the available content width, and Schedule fields use a compact two-column layout on large screens. The timezone selector is a simple dropdown of Canadian cities and regions.

- [x] Reports uses compact rows, type/period filters, and detail/generation dialogs; sidebar hover backgrounds have spacing between items.

- [x] Seeded a broad Canadian employer holiday calendar for 2026–2027 (including optional holidays and weekday observances), preserving existing manual days. Reusable seed script and editable Days off list.

### Reliability improvements (done)

- [x] Disabled persistent Turbopack development caching after cache restoration panics; disabled development Server Function argument logging so notes and questions stay out of terminal logs.

- [x] Expiring scheduler claims, ownership-safe completion/release, and saved-report reuse on retries.
- [x] Ask retrieves common calendar periods, full matching daily logs, and raw notes for days without drafts; bounded context is identified to the AI.
- [x] Verified with an isolated Postgres database, synthetic records, and a mocked Gemini response; lint and typecheck pass. No additional dependencies. CI was added later (GitHub Actions runs lint, typecheck, build and the stdio/HTTP MCP suites against disposable PostgreSQL databases); see the README for the check commands.
- [x] Real Gemini checks with human-style historical notes; local model fallbacks configured after the single-model setup returned HTTP 503. Tagged manual samples and an AI draft are available locally, with record IDs retained for cleanup.

---

## 11. Environment variables

See `.env.example`. Key ones: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_USER_ID`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `APP_TIMEZONE`.

---

## 12. Open questions

- Domain / subdomain to use (e.g. `log.yourdomain.com`).
- ~~Name of the existing Postgres container and its Docker network.~~ Dedicated container `worklog-db` (postgres:16) on network `worklog-net`, port bound to `127.0.0.1:5432` only, data in volume `worklog-pgdata`.
- Default reminder and standup times (currently 17:30 and 09:30, America/Edmonton).
- Preferred writing style for outputs (tone, length, English only?).
- ~~Voice note transcription.~~ Dropped from v1: not needed, and audio can't pass through the privacy filter.


### AI-tool integration (done)

- [x] Official MCP SDK with explicit capture for notes, meetings, achievements (`win`), and to-dos; bounded/paginated entry and task lookup; text/kind editing, deletion, and done/snooze/drop actions.
- [x] Stable request IDs prevent duplicate captures across concurrent requests, retries, and restarts; conflicting payloads are rejected and later user edits stay intact. Date validation uses the configured journal timezone.
- [x] Source attribution and optional source links appear in entry details and Markdown exports. Existing reminder, daily-log, report, privacy, and search flows remain shared.
- [x] Quiet local launcher and Codex registration helper. The SSH launcher uses a non-root, read-only Docker container with server-side environment configuration.
- [x] Verified real stdio protocol, persistence, validation, concurrency/conflicts, edits, achievements, task actions, and safe failures against a disposable database. Live configured SSH save/read/edit/retry/delete smoke passed; temporary entry removed. Added EOF shutdown to release pools/containers on client disconnect. Lint and typecheck pass; all 13 existing simulation groups pass after making one stale fixed-date fixture relative to its test day.

### Reports pagination (done)

- [x] Ten reports per page with Previous/Next, page/range labels, accessible controls, and type/period/page state in the URL. Filters reset to page one and run before database pagination.
- [x] Removed the previous 90-report history cap. Stable ordering, full filtered counts, bounded queries, and safe empty/out-of-range pages; generated reports open even when their periods are outside the current page.
- [x] Verified pagination with 106 synthetic reports, including overlapping filters, counts, validation, and empty states.


### Remote HTTPS MCP (done)

- [x] Streamable HTTP at `/api/mcp` on the Worklog HTTPS origin.
- [x] Settings → Connections creates named per-device credentials with add-only or full journal/task access, one-time token/config copying, last-used metadata, and immediate revocation. Only SHA-256 token hashes are persisted; browser session cookies do not authenticate API requests, and each request rechecks the owner allowlist.
- [x] Stateless per-request SDK transports with JSON responses, strict origin/host checks, 64 KiB body limits, and persistent per-token quotas. The route bypasses only the browser redirect and performs independent bearer-token authentication; existing protected pages/actions still require owner sessions.
- [x] Disposable-database official HTTP client checks cover discovery, full/add-only authorization, journal operations/retries, hashing/ownership, allowlist/revocation, malformed/oversized bodies, and quotas. Lint, typecheck, and production build pass.
- [x] Verified HTTPS capture and journal operations, scope enforcement, and token revocation.


### Full Worklog MCP surface (done)

- [x] Expanded full-access connections to 35 typed tools covering journal overview/last capture, individual/all-history entries, tasks, projects, keyword search/Ask, daily summaries, standups/weekly/monthly/review reports, manual saves, generation/rewrites, approval/deletion, schedule/writing preferences, days off, privacy rules, AI usage, and the browser export link. Add-only credentials still expose just `add_entry`.
- [x] Last-entry lookup distinguishes actual save time (UTC and journal-local date/time) from a backdated log day, handles empty journals, and omits note text. All-history lists paginate and use bounded previews; detail tools return complete records.
- [x] Partial entry edits preserve approved text and deadlines for metadata-only changes; approved rewrites stay separate from originals. Explicit task edits support due dates/reminder times; closed tasks can be reopened. Manual summary/report saves avoid Gemini; AI operations reuse the privacy-filtered services and preserve raw notes. Multi-day report preparation returns missing/stale daily dates for individual generation before retrying.
- [x] UI scope label is Full Worklog access; existing full tokens automatically cover the expanded tools. Copied Codex configuration allows 180-second AI operations. HTTP bodies allow up to 256 KiB for longer Markdown, still bounded. SSH's owner-only environment now includes optional configured Gemini settings, while omitting browser-auth and Telegram secrets.
- [x] All 35 tools exercised via the official MCP client against a disposable database with mocked Gemini responses and verified privacy redaction; stdio and HTTP token/scope/revocation suites, lint, typecheck, formatting, and production build passed.
- [x] Verified all 35 tools, token scopes, revocation, and Gemini generation using synthetic data.
