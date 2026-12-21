# AGENTS.md — Instructions for AI coding assistants

This file is read by AI coding tools (Claude Code, Codex, Cursor, Copilot, etc.). `CLAUDE.md` imports it.

## Project
Worklog: a private, single-user, self-hosted daily work log. Telegram bot for capture, Gemini for writing, Next.js web app for reading/searching/editing. Full plan: `plan.md` — read it before starting any task, and update its milestone checklist when a phase is done.

## Core principle
Least effort for the user. Do not add features that create daily manual work. When in doubt, automate or leave it out.

## Stack
- TypeScript (strict), Next.js App Router in `src/app`, React Server Components by default.
- shadcn/ui + Tailwind CSS v4 + Lucide icons. Add components with `pnpm dlx shadcn@latest add <name>`; do not hand-write copies of shadcn components.
- Postgres via Drizzle ORM (`src/db`), migrations with drizzle-kit. Never edit applied migrations.
- Auth.js (next-auth v5) with Google provider and email allowlist.
- Worker process (`src/worker`): grammY bot (long polling) + node-cron jobs. Run with `pnpm worker`.
- Gemini via `@google/genai`, only from `src/server/ai`.
- Zod for all validation. pnpm for packages.

## Commands
- `pnpm dev` — web app
- `pnpm worker` — bot + scheduler
- `pnpm lint` / `pnpm typecheck` / `pnpm format`
- `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:studio`

## Rules
- **Security first**: every server action / route checks the session; every input is validated with Zod; DB, AI, and secret-handling modules import `server-only`.
- Never log note text, tokens, API keys, or AI prompts/responses.
- Never commit `.env` or real secrets. Add new variables to `.env.example` and to the env schema.
- All text sent to Gemini must pass through the privacy filter (`src/lib/privacy.ts`).
- Raw entries are never overwritten by AI output. AI output is a separate draft.
- Dates: store timestamps in UTC; compute "log day" with `APP_TIMEZONE`.
- Keep the bot restricted to `TELEGRAM_ALLOWED_USER_ID`.
- UI: responsive, dark/light mode, accessible (labels, focus states, keyboard nav), loading skeletons and empty states for every data view.
- Small, focused commits with clear messages. Run lint + typecheck before committing.
- Ask before adding a new dependency that is not listed in `plan.md`.

## Git
- Verify the Git remote before pushing. Never commit deployment credentials, private journal data, or backups.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
