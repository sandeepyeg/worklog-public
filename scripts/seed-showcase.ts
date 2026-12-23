// Fictional showcase seed for a disposable local demo database ONLY.
//
// Run (example):
//   WORKLOG_SHOWCASE_SEED=1 WORKLOG_SHOWCASE_PASSWORD=... DATABASE_URL=postgres://...@127.0.0.1:55433/worklog_showcase_demo \
//     pnpm exec tsx --conditions=react-server scripts/seed-showcase.ts
//
// Safety: requires WORKLOG_SHOWCASE_SEED=1 and the exact loopback database name
// worklog_showcase_demo. It resets that disposable demo database and inserts
// deterministic fictional content. It never reads or copies the personal journal.
//
// Everything here is synthetic. Sample reports/daily logs are seeded stored
// examples ("showcase-example") and are not a record of a live model run.

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "../src/db/client";
import {
  actionItems,
  aiRuns,
  dailyLogs,
  entries,
  localCredentials,
  mcpTokens,
  privacyTerms,
  reports,
  settings,
  skipDays,
  users,
} from "../src/db/schema";
import { extractHashtags } from "../src/lib/tags";
import { hashPassword, verifyPassword } from "../src/server/password";
import {
  assertShowcaseSeedTarget,
  SHOWCASE_DEMO_DATABASE,
  SHOWCASE_SEED_FLAG,
} from "./showcase-seed-guard";

export const SHOWCASE_REFERENCE_DATE = "2026-12-23";
export const SHOWCASE_TIMEZONE = "America/Edmonton";
const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
const DEMO_EMAIL = "alex@example.invalid";
const DEMO_NAME = "Alex Morgan — Demo";

type SeedEntry = {
  n: number;
  logDate: string;
  at: string;
  source: "web" | "telegram" | "mcp";
  kind: "note" | "meeting" | "todo" | "win";
  rawText: string;
  polishedText?: string;
  sourceClient?: string;
  sourceUrl?: string;
  editedAt?: string;
};

// 24 fictional notes across 8 dates (15–25 requested). It reads coherently with
// the seeded daily logs and reports.
const SEED_ENTRIES: SeedEntry[] = [
  {
    n: 1,
    logDate: "2026-12-14",
    at: "2026-12-14T16:10:00Z",
    source: "web",
    kind: "note",
    rawText:
      "Fixed a duplicate notification in Beacon API; added a retry regression check. Follow up on the release checklist Friday. #beacon-api",
    polishedText:
      "Fixed a duplicate notification in Beacon API and added a retry regression check. Follow up on the release checklist on Friday. #beacon-api",
  },
  {
    n: 2,
    logDate: "2026-12-14",
    at: "2026-12-14T18:30:00Z",
    source: "telegram",
    kind: "meeting",
    rawText:
      "Cedar Portal intake sync: agreed to split document review into two steps and name the owner for each handoff. #cedar-portal",
  },
  {
    n: 3,
    logDate: "2026-12-14",
    at: "2026-12-14T21:05:00Z",
    source: "telegram",
    kind: "win",
    rawText: "Atlas Docs search now shows the source page beside each answer. #atlas-docs",
  },
  {
    n: 4,
    logDate: "2026-12-15",
    at: "2026-12-15T15:40:00Z",
    source: "web",
    kind: "note",
    rawText:
      "Investigated delayed webhook delivery in Beacon API. Root cause was a missing idempotency key on the queue consumer. #beacon-api",
  },
  {
    n: 5,
    logDate: "2026-12-15",
    at: "2026-12-15T19:15:00Z",
    source: "mcp",
    kind: "todo",
    rawText: "Confirm Cedar Portal empty-state copy with design by Thursday. #cedar-portal",
    sourceClient: "Codex CLI",
    sourceUrl: "https://example.invalid/codex/tasks/CEDAR-218",
  },
  {
    n: 6,
    logDate: "2026-12-15",
    at: "2026-12-15T21:20:00Z",
    source: "telegram",
    kind: "note",
    rawText:
      "Drafted the Atlas Docs onboarding checklist; still need screenshots for the import step. #atlas-docs",
  },
  {
    n: 7,
    logDate: "2026-12-16",
    at: "2026-12-16T16:25:00Z",
    source: "web",
    kind: "win",
    rawText:
      "Shipped the Beacon API retry dashboard with per-queue latency and failure counts. #beacon-api",
  },
  {
    n: 8,
    logDate: "2026-12-16",
    at: "2026-12-16T18:05:00Z",
    source: "telegram",
    kind: "meeting",
    rawText:
      "Atlas Docs review: shorten release notes, mention draft exports, and keep the changelog plain. #atlas-docs",
  },
  {
    n: 9,
    logDate: "2026-12-16",
    at: "2026-12-16T20:15:00Z",
    source: "web",
    kind: "note",
    rawText:
      "Blocked on staging access for Cedar Portal; requested a scoped service account and documented the request. #cedar-portal",
  },
  {
    n: 10,
    logDate: "2026-12-17",
    at: "2026-12-17T15:10:00Z",
    source: "mcp",
    kind: "note",
    rawText:
      "Reviewed pull request #142 for Beacon API; left comments on the retry backoff test and error mapping. #beacon-api",
    sourceClient: "Codex CLI",
    sourceUrl: "https://example.invalid/codex/reviews/BEACON-142",
    editedAt: "2026-12-17T15:35:00Z",
  },
  {
    n: 11,
    logDate: "2026-12-17",
    at: "2026-12-17T17:50:00Z",
    source: "web",
    kind: "todo",
    rawText: "Add an Atlas Docs import troubleshooting section by Friday. #atlas-docs",
  },
  {
    n: 12,
    logDate: "2026-12-17",
    at: "2026-12-17T19:30:00Z",
    source: "telegram",
    kind: "note",
    rawText:
      "Outlined the Cedar Portal pilot checklist: intake, document upload, review, export. #cedar-portal",
  },
  {
    n: 13,
    logDate: "2026-12-18",
    at: "2026-12-18T17:20:00Z",
    source: "web",
    kind: "win",
    rawText:
      "Cedar Portal pilot build passed the end-to-end checklist on the staging dataset. #cedar-portal",
  },
  {
    n: 14,
    logDate: "2026-12-18",
    at: "2026-12-18T19:10:00Z",
    source: "telegram",
    kind: "note",
    rawText:
      "Closed the duplicate notification bug after the retry regression check passed in staging. #beacon-api",
  },
  {
    n: 15,
    logDate: "2026-12-18",
    at: "2026-12-18T21:00:00Z",
    source: "web",
    kind: "meeting",
    rawText:
      "Weekly planning: priorities are Beacon API queue alerts, Cedar Portal pilot feedback, and Atlas Docs import docs. #beacon-api #cedar-portal #atlas-docs",
  },
  {
    n: 16,
    logDate: "2026-12-21",
    at: "2026-12-21T16:05:00Z",
    source: "web",
    kind: "note",
    rawText:
      "Added alert thresholds for the Beacon API retry backlog and documented the runbook in on-call notes. #beacon-api",
  },
  {
    n: 17,
    logDate: "2026-12-21",
    at: "2026-12-21T18:40:00Z",
    source: "telegram",
    kind: "note",
    rawText:
      "Pilot feedback for Cedar Portal: reviewers want the document list grouped by section; logged as a follow-up. #cedar-portal",
  },
  {
    n: 18,
    logDate: "2026-12-21",
    at: "2026-12-21T20:20:00Z",
    source: "mcp",
    kind: "win",
    rawText:
      "Atlas Docs export now keeps headings and links in downloaded Markdown. #atlas-docs",
    sourceClient: "Codex CLI",
    sourceUrl: "https://example.invalid/codex/changes/ATLAS-77",
  },
  {
    n: 19,
    logDate: "2026-12-22",
    at: "2026-12-22T15:30:00Z",
    source: "web",
    kind: "note",
    rawText:
      "Pair-reviewed the Beacon API retry dashboard filter change with the platform team; simplified the queue selector. #beacon-api",
  },
  {
    n: 20,
    logDate: "2026-12-22",
    at: "2026-12-22T17:45:00Z",
    source: "telegram",
    kind: "todo",
    rawText: "Draft the Cedar Portal pilot recap for the Friday review. #cedar-portal",
  },
  {
    n: 21,
    logDate: "2026-12-22",
    at: "2026-12-22T20:00:00Z",
    source: "web",
    kind: "note",
    rawText: "Fixed a broken anchor link in the Atlas Docs import guide. #atlas-docs",
  },
  {
    n: 22,
    logDate: "2026-12-23",
    at: "2026-12-23T16:10:00Z",
    source: "web",
    kind: "meeting",
    rawText:
      "Cedar Portal standup: staging is green; next step is a short pilot recap and feedback triage. #cedar-portal",
  },
  {
    n: 23,
    logDate: "2026-12-23",
    at: "2026-12-23T18:05:00Z",
    source: "telegram",
    kind: "note",
    rawText:
      "Started the Beacon API release checklist: verify alerts, confirm rollback steps, and update the changelog. #beacon-api",
  },
  {
    n: 24,
    logDate: "2026-12-23",
    at: "2026-12-23T20:15:00Z",
    source: "mcp",
    kind: "note",
    rawText: "Refined Atlas Docs search result copy so source citations are easier to scan. #atlas-docs",
    sourceClient: "Office Codex",
  },
];

const ENTRY_ID = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REPORT_ID = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TOKEN_ID = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const toInstant = (iso: string) => new Date(iso);

function buildDailyLogContent(logDate: string) {
  const byDate: Record<string, string> = {
    "2026-12-14": `## Done
- Fixed the duplicate notification in Beacon API and added a retry regression check.
- Started the Cedar Portal intake review split with clear handoff owners.

## Meetings
- Cedar Portal intake sync: split document review into two steps.

## Wins
- Atlas Docs search now shows the source page beside each answer.

## Action items
- [ ] Follow up on the Beacon release checklist Friday.
- [ ] Draft Cedar Portal recap for the Friday review.`,
    "2026-12-18": `## Done
- Closed the duplicate notification bug after staging verification.
- Cedar Portal pilot build passed the end-to-end checklist on the staging dataset.

## Meetings
- Weekly planning set priorities for queue alerts, pilot feedback and import docs.

## Blockers
- None blocking. Atlas Docs import troubleshooting section is still open.

## Action items
- [ ] Add the Atlas Docs import troubleshooting section.
- [ ] Carry the Beacon alert thresholds into next week.`,
    "2026-12-21": `## Done
- Added alert thresholds for the Beacon API retry backlog and wrote the on-call runbook entry.
- Atlas Docs download export now keeps headings and links.

## Meetings
- Triage of Cedar Portal pilot feedback: reviewers want the document list grouped by section.

## Action items
- [ ] Review the retry dashboard filter change with the platform team.
- [ ] Draft the Cedar Portal pilot recap.`,
    "2026-12-22": `## Done
- Pair-reviewed the Beacon API retry dashboard filter change.
- Fixed a broken anchor link in the Atlas Docs import guide.

## Action items
- [ ] Draft the Cedar Portal pilot recap for the Friday review.
- [ ] Start the Beacon API release checklist.`,
    "2026-12-23": `## Done
- Reviewed the Beacon API release checklist: alerts, rollback notes, changelog.
- Refined Atlas Docs search result copy for source citations.

## Meetings
- Cedar Portal standup: staging is green; move to pilot recap and feedback triage.

## Blockers
- None. Waiting on design confirmation for Cedar Portal empty-state copy.

## Action items
- [ ] Run the Beacon API release checklist end to end.
- [ ] Send the Cedar Portal pilot recap to the review group.
- [ ] Confirm the Atlas Docs import troubleshooting section.`,
  };
  return byDate[logDate] ?? `## Done\n- Captured work for ${logDate}.`;
}

const WEEKLY_CURRENT_CONTENT = `## Week in brief

A focused, steady week: Cedar Portal moved from pilot preparation into a green staging build, Beacon API's notification bug was closed and its retry dashboard reviewed, and Atlas Docs shipped export improvements.

## Highlights

- **Cedar Portal** — staging is green; pilot build passed the end-to-end checklist. Standup surfaced one follow-up: reviewers want the document list grouped by section.
- **Beacon API** — fixed duplicate notifications, added a retry regression check, and added alert thresholds for the retry backlog. The release checklist is in progress.
- **Atlas Docs** — download export preserves headings and links; fixed a broken anchor in the import guide and polished search citation copy.

## By project

### #beacon-api
- Added retry backlog alert thresholds and documented the on-call runbook.
- Pair-reviewed the retry dashboard filter change with the platform team.

### #cedar-portal
- Piloted the green staging build and triaged feedback into a follow-up.
- Preparing a short pilot recap for the Friday review.

### #atlas-docs
- Shipped Markdown export fidelity fixes and corrected the import guide anchor.

## Next week

1. Run the Beacon API release checklist and verify alerts.
2. Share the Cedar Portal pilot recap.
3. Finish the Atlas Docs import troubleshooting section.`;

const WEEKLY_PRIOR_CONTENT = `## Week in brief

Cleared the way for the Cedar Portal pilot, fixed the root cause of delayed Beacon API webhook delivery, and started the Atlas Docs import guide.

## Highlights

- **Cedar Portal** — pilot checklist defined (intake, upload, review, export); staging access was the main blocker.
- **Beacon API** — duplicate notification fixed with a retry regression check; delayed delivery traced to a missing idempotency key.
- **Atlas Docs** — search citations show the source page; onboarding checklist drafted.

## By project

### #beacon-api
- Fixed duplicate notifications and verified the regression in staging.
- Traced delayed webhook delivery and added the missing idempotency key.

### #cedar-portal
- Agreed the two-step document review flow and named handoff owners.
- Requested a scoped staging service account.

### #atlas-docs
- Shipped source-page citations beside search answers.

## Next week

1. Ship the Beacon API retry dashboard.
2. Finish Atlas Docs import troubleshooting notes.
3. Keep Cedar Portal pilot feedback moving.`;

async function seed() {
  assertShowcaseSeedTarget({
    flag: process.env[SHOWCASE_SEED_FLAG],
    databaseUrl: process.env.DATABASE_URL,
  });

  const password = process.env.WORKLOG_SHOWCASE_PASSWORD;
  if (!password || password.length < 8 || password.length > 256) {
    throw new Error(
      "Set WORKLOG_SHOWCASE_PASSWORD (8-256 characters) for the disposable demo account.",
    );
  }

  const db = getDb();

  // Reset only the guarded disposable demo database.
  await db.execute(sql`
    TRUNCATE TABLE
      "entries", "daily_logs", "reports", "action_items", "skip_days",
      "privacy_terms", "settings", "ai_runs", "job_runs", "telegram_messages",
      "mcp_tokens", "login_limits", "local_credentials", "session", "account",
      "verificationToken", "user"
    RESTART IDENTITY CASCADE
  `);

  const passwordHash = await hashPassword(password);
  if (!(await verifyPassword(password, passwordHash))) {
    throw new Error("Seeded password hash did not verify.");
  }

  await db.insert(users).values({
    id: DEMO_USER_ID,
    name: DEMO_NAME,
    email: DEMO_EMAIL,
    emailVerified: null,
    image: null,
  });
  await db.insert(localCredentials).values({
    username: "owner",
    userId: DEMO_USER_ID,
    passwordHash,
  });

  await db.insert(settings).values({
    id: 1,
    timezone: SHOWCASE_TIMEZONE,
    reminderTime: "17:30",
    standupTime: "09:30",
    weeklyReportDay: 5,
    weeklyReportTime: "16:00",
    monthlyReportTime: "16:00",
    skipWeekends: true,
    writingStyle: "Concise, plain English. Short bullet points.",
    outputLanguage: "English",
  });

  await db.insert(entries).values(
    SEED_ENTRIES.map((entry) => ({
      id: ENTRY_ID(entry.n),
      createdAt: toInstant(entry.at),
      logDate: entry.logDate,
      source: entry.source,
      kind: entry.kind,
      sourceClient: entry.sourceClient ?? null,
      sourceUrl: entry.sourceUrl ?? null,
      mcpPayloadHash: null,
      rawText: entry.rawText,
      polishedText: entry.polishedText ?? null,
      editedAt: entry.editedAt ? toInstant(entry.editedAt) : null,
      telegramMessageId: null,
      tags: [...new Set(extractHashtags(`${entry.rawText} ${entry.polishedText ?? ""}`))],
    })),
  );

  // Tasks: distinct states (open due today, overdue, snoozed, done, dropped).
  const todoByN = new Map(SEED_ENTRIES.filter((e) => e.kind === "todo").map((e) => [e.n, e]));
  await db.insert(actionItems).values([
    {
      id: "40000000-0000-4000-8000-000000000001",
      text: "Confirm Cedar Portal empty-state copy with design",
      sourceEntryId: ENTRY_ID(todoByN.get(5)!.n),
      dueDate: "2026-12-24",
      remindAt: null,
      doneAt: null,
      droppedAt: null,
      nudgeCount: 1,
      createdAt: toInstant("2026-12-15T19:15:00Z"),
    },
    {
      id: "40000000-0000-4000-8000-000000000002",
      text: "Add an Atlas Docs import troubleshooting section",
      sourceEntryId: ENTRY_ID(todoByN.get(11)!.n),
      dueDate: "2026-12-23",
      remindAt: null,
      doneAt: null,
      droppedAt: null,
      nudgeCount: 2,
      createdAt: toInstant("2026-12-17T17:50:00Z"),
    },
    {
      id: "40000000-0000-4000-8000-000000000003",
      text: "Draft the Cedar Portal pilot recap for the Friday review",
      sourceEntryId: ENTRY_ID(todoByN.get(20)!.n),
      dueDate: "2026-12-22",
      remindAt: toInstant("2026-12-29T16:00:00Z"),
      doneAt: null,
      droppedAt: null,
      nudgeCount: 2,
      createdAt: toInstant("2026-12-22T17:45:00Z"),
    },
    {
      id: "40000000-0000-4000-8000-000000000004",
      text: "Follow up on the release checklist Friday",
      sourceEntryId: ENTRY_ID(1),
      dueDate: "2026-12-18",
      remindAt: null,
      doneAt: toInstant("2026-12-18T21:30:00Z"),
      droppedAt: null,
      nudgeCount: 1,
      createdAt: toInstant("2026-12-14T16:10:00Z"),
    },
    {
      id: "40000000-0000-4000-8000-000000000005",
      text: "Archive the old staging notes",
      sourceEntryId: ENTRY_ID(12),
      dueDate: null,
      remindAt: null,
      doneAt: null,
      droppedAt: toInstant("2026-12-18T17:00:00Z"),
      nudgeCount: 0,
      createdAt: toInstant("2026-12-17T19:30:00Z"),
    },
  ]);

  const entryIdsForDate = (date: string) =>
    SEED_ENTRIES.filter((e) => e.logDate === date).map((e) => ENTRY_ID(e.n));

  await db.insert(dailyLogs).values([
    {
      id: "50000000-0000-4000-8000-000000000001",
      logDate: "2026-12-14",
      contentMd: buildDailyLogContent("2026-12-14"),
      status: "approved",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-14T22:10:00Z"),
      editedAt: null,
      entryIdsUsed: entryIdsForDate("2026-12-14"),
    },
    {
      id: "50000000-0000-4000-8000-000000000002",
      logDate: "2026-12-18",
      contentMd: buildDailyLogContent("2026-12-18"),
      status: "approved",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-18T22:05:00Z"),
      editedAt: null,
      entryIdsUsed: entryIdsForDate("2026-12-18"),
    },
    {
      id: "50000000-0000-4000-8000-000000000003",
      logDate: "2026-12-21",
      contentMd: buildDailyLogContent("2026-12-21"),
      status: "approved",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-21T22:00:00Z"),
      editedAt: null,
      entryIdsUsed: entryIdsForDate("2026-12-21"),
    },
    {
      id: "50000000-0000-4000-8000-000000000004",
      logDate: "2026-12-22",
      contentMd: buildDailyLogContent("2026-12-22"),
      status: "draft",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-22T22:15:00Z"),
      editedAt: null,
      entryIdsUsed: entryIdsForDate("2026-12-22"),
    },
    {
      id: "50000000-0000-4000-8000-000000000005",
      logDate: "2026-12-23",
      contentMd: buildDailyLogContent("2026-12-23"),
      status: "draft",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-23T22:05:00Z"),
      editedAt: null,
      entryIdsUsed: entryIdsForDate("2026-12-23"),
    },
  ]);

  await db.insert(reports).values([
    {
      id: REPORT_ID(1),
      type: "standup",
      periodStart: "2026-12-22",
      periodEnd: "2026-12-22",
      contentMd: `## Yesterday
- Set Beacon API retry backlog alert thresholds and documented the on-call runbook.
- Triaged Cedar Portal pilot feedback and captured the document-list grouping follow-up.

## Today
- Pair-review the Beacon API retry dashboard filter change.
- Draft the Cedar Portal pilot recap and fix the Atlas Docs import guide anchor.

## Blockers
- None blocking.`,
      status: "approved",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-22T16:35:00Z"),
      editedAt: null,
    },
    {
      id: REPORT_ID(2),
      type: "standup",
      periodStart: "2026-12-23",
      periodEnd: "2026-12-23",
      contentMd: `## Yesterday
- Pair-reviewed the Beacon API retry dashboard filter change with the platform team.
- Fixed a broken anchor link in the Atlas Docs import guide.

## Today
- Confirm Cedar Portal staging is green and prepare the pilot recap.
- Start the Beacon API release checklist: alerts, rollback steps, changelog.

## Blockers
- None. Waiting on design confirmation for Cedar Portal empty-state copy.`,
      status: "approved",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-23T16:35:00Z"),
      editedAt: null,
    },
    {
      id: REPORT_ID(3),
      type: "weekly",
      periodStart: "2026-12-14",
      periodEnd: "2026-12-18",
      contentMd: WEEKLY_PRIOR_CONTENT,
      status: "approved",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-18T23:05:00Z"),
      editedAt: null,
    },
    {
      id: REPORT_ID(4),
      type: "weekly",
      periodStart: "2026-12-21",
      periodEnd: "2026-12-23",
      contentMd: WEEKLY_CURRENT_CONTENT,
      status: "draft",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-23T23:10:00Z"),
      editedAt: null,
    },
    {
      id: REPORT_ID(5),
      type: "monthly",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-23",
      contentMd: `## December wins

- **Cedar Portal pilot build** passed the end-to-end checklist on the staging dataset.
- **Beacon API duplicate notifications** fixed, with a retry regression check and retry-backlog alert thresholds.
- **Atlas Docs search and export** improvements: source-page citations, headings/links preserved in Markdown, and a corrected import guide.

## Themes

- Reliability work paid off: retries, idempotency and alerts are now documented and observable.
- Pilot feedback is being turned into small, owned follow-ups instead of a long backlog.

## Reuse next month

- Release checklists with explicit alert and rollback verification.
- Short pilot recaps tied to concrete evidence.`,
      status: "draft",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-23T23:20:00Z"),
      editedAt: null,
    },
    {
      id: REPORT_ID(6),
      type: "review",
      periodStart: "2026-10-01",
      periodEnd: "2026-12-23",
      contentMd: `## Summary

Over the quarter I focused on reliability and delivery across three products: Cedar Portal (pilot readiness), Beacon API (notification and retry reliability), and Atlas Docs (search citations and export quality).

## Outcomes

- **Cedar Portal** — piloted a green staging build through an end-to-end checklist and turned reviewer feedback into a scoped follow-up.
- **Beacon API** — resolved duplicate notifications, added regression coverage, introduced retry-backlog alerts and a runbook, and reviewed the retry dashboard change.
- **Atlas Docs** — improved source citations in search and preserved headings/links in Markdown exports.

## How I worked

- Wrote short notes as work happened, which made standups and weekly summaries quick to assemble.
- Kept follow-ups explicit: each action item has an owner, due date and context.

## Next quarter

- Finish the Beacon API release checklist and confirm rollback steps.
- Share the Cedar Portal pilot recap and close remaining feedback.
- Finish the Atlas Docs import troubleshooting guide.`,
      status: "draft",
      model: "showcase-example",
      generatedAt: toInstant("2026-12-23T23:30:00Z"),
      editedAt: null,
    },
  ]);

  await db.insert(privacyTerms).values([
    { term: "Cedar Portal", replacement: "Client A" },
    { term: "Beacon API", replacement: "Service B" },
    { term: "Atlas Docs", replacement: "Product C" },
  ]);

  await db.insert(skipDays).values([
    { date: "2026-12-24", reason: "Personal day" },
    { date: "2026-12-25", reason: "Canada — Christmas Day" },
    { date: "2026-12-28", reason: "Canada — Boxing Day (observed)" },
    { date: "2027-01-01", reason: "Canada — New Year's Day" },
  ]);

  const fakeHash = (label: string) => createHash("sha256").update(label).digest("hex");
  await db.insert(mcpTokens).values([
    {
      id: TOKEN_ID(1),
      userId: DEMO_USER_ID,
      name: "Office Codex",
      access: "full",
      tokenHash: fakeHash("showcase-demo-placeholder-token-1"),
      createdAt: toInstant("2026-12-10T17:00:00Z"),
      lastUsedAt: toInstant("2026-12-23T20:15:00Z"),
      revokedAt: null,
    },
    {
      id: TOKEN_ID(2),
      userId: DEMO_USER_ID,
      name: "Laptop Codex",
      access: "capture",
      tokenHash: fakeHash("showcase-demo-placeholder-token-2"),
      createdAt: toInstant("2026-12-15T14:30:00Z"),
      lastUsedAt: toInstant("2026-12-22T19:45:00Z"),
      revokedAt: null,
    },
    {
      id: TOKEN_ID(3),
      userId: DEMO_USER_ID,
      name: "Old tablet",
      access: "capture",
      tokenHash: fakeHash("showcase-demo-placeholder-token-3"),
      createdAt: toInstant("2026-11-20T16:00:00Z"),
      lastUsedAt: toInstant("2026-12-01T18:10:00Z"),
      revokedAt: toInstant("2026-12-02T15:00:00Z"),
    },
  ]);

  // Metadata-only AI usage examples (no prompt/response text; not live model runs).
  await db.insert(aiRuns).values([
    { purpose: "daily_log", model: "gemini-3.5-flash", inputChars: 640, outputChars: 410, durationMs: 2100, status: "success", createdAt: toInstant("2026-12-14T22:08:00Z") },
    { purpose: "standup", model: "gemini-3.5-flash", inputChars: 420, outputChars: 260, durationMs: 1700, status: "success", createdAt: toInstant("2026-12-22T16:32:00Z") },
    { purpose: "standup", model: "gemini-3.5-flash", inputChars: 450, outputChars: 280, durationMs: 1900, status: "success", createdAt: toInstant("2026-12-23T16:32:00Z") },
    { purpose: "weekly", model: "gemini-3.5-flash", inputChars: 1450, outputChars: 880, durationMs: 4100, status: "success", createdAt: toInstant("2026-12-18T23:02:00Z") },
    { purpose: "weekly", model: "gemini-3.5-flash-lite", inputChars: 1620, outputChars: 910, durationMs: 2900, status: "success", createdAt: toInstant("2026-12-23T23:08:00Z") },
    { purpose: "monthly", model: "gemini-3.5-flash", inputChars: 2400, outputChars: 1200, durationMs: 5200, status: "success", createdAt: toInstant("2026-12-23T23:18:00Z") },
    { purpose: "rewrite", model: "gemini-3.5-flash-lite", inputChars: 240, outputChars: 210, durationMs: 1400, status: "success", createdAt: toInstant("2026-12-16T17:55:00Z") },
    { purpose: "daily_log", model: "gemini-3.5-flash", inputChars: 720, outputChars: 0, durationMs: 600, status: "error", errorCode: "rate_limited", createdAt: toInstant("2026-12-22T22:12:00Z") },
    { purpose: "daily_log", model: "gemini-3.5-flash-lite", inputChars: 720, outputChars: 430, durationMs: 1800, status: "success", createdAt: toInstant("2026-12-22T22:14:00Z") },
    { purpose: "ask", model: "gemini-3.5-flash", inputChars: 1100, outputChars: 350, durationMs: 3200, status: "success", createdAt: toInstant("2026-12-21T19:00:00Z") },
    { purpose: "review", model: "gemini-3.5-flash", inputChars: 3100, outputChars: 1600, durationMs: 6300, status: "success", createdAt: toInstant("2026-12-23T23:28:00Z") },
  ]);

  await closeDb();

  console.log(
    JSON.stringify(
      {
        seeded: true,
        database: SHOWCASE_DEMO_DATABASE,
        referenceDate: SHOWCASE_REFERENCE_DATE,
        timezone: SHOWCASE_TIMEZONE,
        user: DEMO_NAME,
        email: DEMO_EMAIL,
        entries: SEED_ENTRIES.length,
        dates: new Set(SEED_ENTRIES.map((e) => e.logDate)).size,
        projects: [...new Set(SEED_ENTRIES.flatMap((e) => extractHashtags(e.rawText)))].sort(),
        reports: 6,
        dailyLogs: 5,
        actionItems: 5,
        connections: 3,
        privacyTerms: 3,
        skipDays: 4,
        aiRunMetadataRows: 11,
        note: "All content is fictional. Seeded reports/drafts are stored examples, not live AI runs.",
      },
      null,
      2,
    ),
  );
}

seed().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Showcase seed failed");
  await closeDb().catch(() => undefined);
  process.exitCode = 1;
});
