import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { getDb, closeDb } from "../src/db/client";
import { createEntry, updateEntryText, listEntriesForDate } from "../src/server/services/entries";
import { generateDailyLog } from "../src/server/services/daily-logs";
import { askLog } from "../src/server/services/search";
import { AiError } from "../src/server/ai/gemini";
async function main() {
  if (new URL(process.env.DATABASE_URL!).pathname !== "/worklog_simulation")
    throw new Error("Test database required");
  await getDb().execute(
    sql`truncate entries, daily_logs, reports, action_items, privacy_terms, skip_days, job_runs, ai_runs, telegram_messages cascade`,
  );
  const notes = [
    [
      "2026-06-12",
      "mtg: talked thru old checkout timeouts w dev, nobody sure why it happens yet #payments #manualtest",
    ],
    [
      "2026-08-18",
      "finally found payment retry thing. was trying 5 times, changed to max 2. DEMO-1432. seems ok locally, not shipped yet #payments #manualtest",
    ],
    ["2026-08-18", "todo: get someone to review retry fix by friday #payments #manualtest"],
    [
      "2026-09-08",
      "mtg w design, demo launch pushed from 12th to 14th coz design signoff late. i own release checklist #launch #manualtest",
    ],
    [
      "2026-09-08",
      "todo: finish release checklist by friday, still need rollback steps #launch #manualtest",
    ],
    [
      "2026-09-09",
      "review done for retries, couple nits fixed. waiting on staging creds tho #payments #manualtest",
    ],
    [
      "2026-09-10",
      "got staging access finally. retry tests passed, 0 dup charges in test run #payments #manualtest",
    ],
    [
      "2026-09-15",
      "win: demo went live today. checklist done incl rollback, design approved yesterday #launch #manualtest",
    ],
    [
      "2026-09-24",
      "mtg: support still seeing failed orders, asked me if retry change can go out this week #payments #manualtest",
    ],
    [
      "2026-09-29",
      "win: payment retries shipped. recovered 47 failed orders overnight, no double charges so far #payments #manualtest",
    ],
    [
      "2026-10-01",
      "keeping an eye on retry logs. nothing weird yet. need to write tiny support note #payments #manualtest",
    ],
    ["2026-10-06", "todo: send support the retry howto by friday #payments #manualtest"],
  ];
  let correction = "";
  for (const [date, text] of notes) {
    const entry = await createEntry({ source: "web", logDate: date, text });
    if (date === "2026-09-08" && text.startsWith("mtg")) correction = entry.id;
  }
  await updateEntryText(
    correction,
    "mtg w design, correction launch is 15th not 14th. moved from 12th coz design signoff late. i own release checklist #launch #manualtest",
  );
  const rawBefore = await listEntriesForDate("2026-09-08");
  const draft = await generateDailyLog("2026-09-08");
  assert.match(draft.contentMd, /15/);
  assert.match(draft.contentMd, /design/i);
  assert.match(draft.contentMd, /checklist/i);
  assert.deepEqual(
    (await listEntriesForDate("2026-09-08")).map((e) => e.rawText),
    rawBefore.map((e) => e.rawText),
  );
  console.log(
    "PASS real AI daily draft preserves corrected date, design delay, checklist and raw notes",
  );
  const questions = [
    {
      question: "When did I change payment retries and what changed?",
      project: "payments",
      date: "2026-08-18",
      patterns: [/2|two/i, /5|five/i],
    },
    {
      question: "Why did the demo launch move and what was my responsibility?",
      project: "launch",
      date: "2026-09-08",
      patterns: [/design/i, /checklist/i],
    },
    {
      question: "What did I ship last month on payments and how many orders did it recover?",
      project: "payments",
      date: "2026-09-29",
      patterns: [/47/],
    },
    {
      question: "Did I finish a payroll migration?",
      project: undefined,
      date: undefined,
      patterns: [/no |not |don't|cannot|can't|doesn.t|do not|does not/i],
    },
  ];
  for (const [index, q] of questions.entries()) {
    const answer = await askLog(q.question, q.project);
    if (answer.aiError) throw new Error("Historical Ask request failed");
    assert.ok(answer.answer);
    for (const pattern of q.patterns) assert.match(answer.answer!, pattern);
    if (q.date) assert.ok(answer.sourceDates.includes(q.date));
    console.log(
      `PASS real AI historical question ${index + 1}: expected facts and source dates verified`,
    );
  }
  console.log(
    "PASS human-style history: June through October, corrections, project filters, prior-month retrieval and unknown work",
  );
}
main()
  .finally(closeDb)
  .catch((e: unknown) => {
    console.error(
      e instanceof AiError
        ? `Historical AI check failed: ${e.code}, HTTP ${e.status ?? "unknown"}`
        : "Historical AI quality check failed",
    );
    process.exitCode = 1;
  });
