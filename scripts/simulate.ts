// Local regression checks. Use a disposable database named worklog_simulation.
// All external calls are mocked; no real notes, credentials, or messages are used.
import assert from "node:assert/strict";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, closeDb } from "../src/db/client";
import { aiRuns, dailyLogs, entries, users, sessions } from "../src/db/schema";
import {
  createEntry,
  getEntry,
  updateEntryText,
  deleteEntry,
  listEntriesForDate,
  getEntryByTelegramMessageId,
} from "../src/server/services/entries";
import {
  listOpenActionItems,
  listActionItemsForDate,
  markActionItemDone,
  snoozeActionItem,
  dropActionItem,
} from "../src/server/services/action-items";
import {
  ensureDailyLog,
  generateDailyLog,
  approveDailyLog,
  updateDailyLogContent,
  isDailyLogStale,
} from "../src/server/services/daily-logs";
import {
  generateWeekly,
  generateMonthly,
  generateStandup,
  generateReview,
} from "../src/server/services/reports";
import { rewriteDailyLog } from "../src/server/services/rewrite";
import { getSettings } from "../src/server/services/settings";
import { upsertPrivacyTerm } from "../src/server/services/privacy-terms";
import { askLog, searchLog } from "../src/server/services/search";
import { generateJsonWithModel, AiError } from "../src/server/ai/gemini";
import { createBot } from "../src/worker/bot";
import { tick } from "../src/worker/scheduler";
import {
  acquireJobRun,
  completeJobRun,
  releaseJobRun,
  claimJobRun,
  JOB_LEASE_MS,
} from "../src/server/services/job-runs";
import { isSkipDay } from "../src/server/services/skip-days";
import { questionDateRange } from "../src/lib/question-dates";
import { todayLogDate, addDays, startOfMonth, toLogDate } from "../src/lib/dates";
import { parseDueDate } from "../src/lib/due-dates";
import { buildExport } from "../src/server/export/export";

const target = process.env.SIMULATION_DATABASE_URL;
if (!target || new URL(target).pathname !== "/worklog_simulation") {
  throw new Error("Set SIMULATION_DATABASE_URL to a disposable worklog_simulation database.");
}
Object.assign(process.env, {
  DATABASE_URL: target,
  APP_TIMEZONE: "UTC",
  GEMINI_API_KEY: "simulation-only",
  GEMINI_MODELS: "gemini-simulation-primary,gemini-simulation-fallback",
  TELEGRAM_ALLOWED_USER_ID: "1",
  TELEGRAM_BOT_TOKEN: "123456:abcdefghijklmnopqrstuvwxyz1234567890",
});
let checks = 0;
async function check(name: string, work: () => Promise<void> | void) {
  try {
    await work();
    checks++;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.stack
            ?.split("\n")
            .filter((line) => line.trim().startsWith("at "))
            .slice(0, 3)
            .join("\n")
        : "Test failed",
    );
    throw new Error(`Simulation failed: ${name}`);
  }
}
let prompt = "";
let failNext = false;
let invalidJson = false;
let blockNext = false;
let calls = 0;
const knownDay = todayLogDate("UTC");
function sample(schema: Record<string, unknown>, field = ""): unknown {
  if (schema.type === "object")
    return Object.fromEntries(
      Object.entries(schema.properties as Record<string, Record<string, unknown>>).map(
        ([key, value]) => [key, sample(value, key)],
      ),
    );
  if (schema.type === "array")
    return field === "sourceDates"
      ? [knownDay, "2020-01-02", "1900-01-01"]
      : [sample(schema.items as Record<string, unknown>, field)];
  if (field === "project") return "demo";
  if (field === "title") return "Done";
  return "Client A completed the synthetic demo";
}
globalThis.fetch = async (_input, init) => {
  calls++;
  const body = JSON.parse(String(init?.body));
  prompt = JSON.stringify(body);
  assert.ok(!prompt.includes("SecretExampleCorp"));
  assert.ok(!prompt.includes("example.person@example.com"));
  if (failNext) {
    failNext = false;
    return new Response(
      JSON.stringify({
        error: { code: 429, message: "Synthetic rate limit", status: "RESOURCE_EXHAUSTED" },
      }),
      { status: 429 },
    );
  }
  if (blockNext) {
    blockNext = false;
    return new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), {
      headers: { "content-type": "application/json" },
    });
  }
  const text = invalidJson
    ? "not-json"
    : JSON.stringify(sample(body.generationConfig.responseJsonSchema));
  return new Response(
    JSON.stringify({
      candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
    }),
    { headers: { "content-type": "application/json" } },
  );
};

async function main() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await db.execute(
    sql`truncate entries, daily_logs, reports, action_items, settings, privacy_terms, skip_days, job_runs, ai_runs, telegram_messages, "user" cascade`,
  );
  await getSettings();
  await check("capture, project tags, due dates, editing and validation", async () => {
    const note = await createEntry({
      source: "web",
      text: "todo: Complete synthetic demo by tomorrow #Demo",
      logDate: knownDay,
    });
    assert.equal(note.kind, "todo");
    assert.deepEqual(note.tags, ["demo"]);
    let open = await listOpenActionItems();
    const actionId = open[0].id;
    assert.equal(open.length, 1);
    assert.equal(open[0].dueDate, addDays(knownDay, 1));
    await snoozeActionItem(open[0].id);
    await updateEntryText(note.id, "todo: Complete updated synthetic demo by friday #Demo");
    open = await listOpenActionItems();
    assert.equal(open[0].id, actionId);
    assert.ok(open[0].remindAt);
    await assert.rejects(() => createEntry({ source: "web", text: " " }));
    await assert.rejects(() => createEntry({ source: "web", text: "x".repeat(8001) }));
    assert.equal(parseDueDate("complete by eow", "2026-10-07"), "2026-10-09");
    assert.equal(toLogDate(new Date("2026-10-08T01:00:00Z"), "America/Edmonton"), "2026-10-07");
  });
  await upsertPrivacyTerm({ term: "SecretExampleCorp", replacement: "Client A" });
  await createEntry({
    source: "web",
    text: "win: SecretExampleCorp demo shipped; emailed example.person@example.com #demo",
    logDate: knownDay,
  });
  await check(
    "approved capture keeps originals, retries safely and searches approved edits",
    async () => {
      const id = crypto.randomUUID();
      const input = {
        id,
        text: "need to send test notes by friday #capturetest",
        polishedText: `Send the quartz rollback notes by ${addDays(knownDay, 2)} #capturetest`,
        kind: "todo" as const,
        source: "web" as const,
      };
      const first = await createEntry(input);
      const retried = await createEntry(input);
      assert.equal(first.id, retried.id);
      assert.equal(first.kind, "todo");
      assert.equal(first.rawText, input.text);
      assert.equal(first.polishedText, input.polishedText);
      const tasks = (await listOpenActionItems()).filter((item) => item.sourceEntryId === id);
      assert.equal(tasks.length, 1);
      assert.equal(tasks[0].dueDate, addDays(knownDay, 2));
      assert.ok((await searchLog("quartz")).some((hit) => hit.id === id));
      const indexes = await db.execute<{ indexname: string }>(
        sql`select indexname from pg_indexes where tablename = 'entries' and indexname = 'entries_search_idx'`,
      );
      assert.equal(indexes.length, 1);
      await markActionItemDone(tasks[0].id);
      assert.ok(
        (await listActionItemsForDate(first.logDate)).find((item) => item.sourceEntryId === id)
          ?.doneAt,
      );
      await updateEntryText(id, "todo: send amended notes by friday #capturetest");
      assert.equal((await getEntry(id))?.polishedText, null);
      await deleteEntry(id);
    },
  );

  await check("AI fallback, privacy redaction, restoration and metadata", async () => {
    const before = calls;
    failNext = true;
    const log = await generateDailyLog(knownDay);
    assert.equal(calls - before, 2);
    assert.equal(log.model, "gemini-simulation-fallback");
    assert.ok(log.contentMd.includes("SecretExampleCorp"));
    assert.ok(prompt.includes("Client A"));
    assert.ok(prompt.includes("[email]"));
    const attempts = await db.select().from(aiRuns);
    assert.ok(attempts.some((a) => a.errorCode === "rate_limited"));
    assert.ok(attempts.some((a) => a.status === "success"));
    assert.ok(!(await db.select().from(entries)).some((e) => e.rawText === log.contentMd));
  });
  await check("stale drafts refresh; approved/manual drafts stay protected", async () => {
    let log = (await ensureDailyLog(knownDay))!;
    await createEntry({ source: "web", text: "Another synthetic change", logDate: knownDay });
    assert.ok(isDailyLogStale(log, await listEntriesForDate(knownDay)));
    log = (await ensureDailyLog(knownDay))!;
    assert.ok(!isDailyLogStale(log, await listEntriesForDate(knownDay)));
    await approveDailyLog(knownDay);
    const before = calls;
    await createEntry({ source: "web", text: "Change after approval", logDate: knownDay });
    assert.equal((await ensureDailyLog(knownDay))!.status, "approved");
    assert.equal(calls, before);
    await updateDailyLogContent(knownDay, "## Done\n- Manually corrected synthetic draft");
    assert.ok((await ensureDailyLog(knownDay))!.contentMd.includes("Manually corrected"));
    assert.equal(calls, before);
    await rewriteDailyLog(knownDay, "Make it shorter");
    assert.ok((await ensureDailyLog(knownDay))!.editedAt);
  });
  await check("weekly, monthly, standup and performance review generation", async () => {
    await createEntry({
      source: "web",
      text: "Synthetic previous-day win #demo",
      logDate: addDays(knownDay, -1),
    });
    assert.equal((await generateStandup(knownDay)).type, "standup");
    assert.equal((await generateWeekly(knownDay)).type, "weekly");
    assert.equal((await generateMonthly(knownDay)).type, "monthly");
    assert.equal((await generateReview(addDays(knownDay, -2), knownDay)).type, "review");
  });
  await check("Ask date/project filtering, older full log context and large records", async () => {
    const lastMonth = addDays(startOfMonth(knownDay), -1);
    await createEntry({
      source: "web",
      text: "IN_PERIOD synthetic delivery #demo",
      logDate: lastMonth,
    });
    await createEntry({
      source: "web",
      text: "OTHER_PROJECT synthetic delivery #other",
      logDate: lastMonth,
    });
    await askLog("what did I deliver last month", "demo");
    assert.ok(prompt.includes("IN_PERIOD"));
    assert.ok(!prompt.includes("OTHER_PROJECT"));
    await db
      .insert(dailyLogs)
      .values({ logDate: "2020-01-02", contentMd: "Quasar release EXACT_OLD_DETAIL" });
    const answer = await askLog("quasar");
    assert.equal(answer.aiError, undefined);
    assert.ok(prompt.includes("EXACT_OLD_DETAIL"));
    assert.ok(!answer.sourceDates.includes("1900-01-01"));
    await db
      .insert(dailyLogs)
      .values({ logDate: "2019-01-01", contentMd: "hugeword ".repeat(4000) });
    await askLog("hugeword");
    assert.ok(prompt.includes("Record truncated"));
    assert.ok(prompt.includes("selection of records"));
    assert.deepEqual(questionDateRange("last month", "2024-03-02"), {
      from: "2024-02-01",
      to: "2024-02-29",
    });
    assert.deepEqual(questionDateRange("last week", "2026-10-05"), {
      from: "2026-09-28",
      to: "2026-10-04",
    });
  });
  const bot = createBot();
  bot.botInfo = {
    id: 123456,
    is_bot: true,
    first_name: "Simulation",
    username: "simulation_bot",
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
    can_manage_bots: false,
    supports_join_request_queries: false,
  };
  let sent = 1000;
  let failSendNext = false;
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === "sendMessage" && failSendNext) {
      failSendNext = false;
      throw new Error("Synthetic Telegram failure");
    }
    if (method === "sendMessage")
      return {
        ok: true,
        result: {
          message_id: sent++,
          date: Math.floor(Date.now() / 1000),
          chat: { id: 1, type: "private" },
          text: (payload as { text: string }).text,
        },
      } as never;
    return { ok: true, result: true } as never;
  });
  let updateId = 0;
  async function message(text: string, id = ++updateId, owner = 1, type = "private", edit = false) {
    const msg = {
      message_id: id,
      date: Math.ceil(Date.now() / 1000),
      from: { id: owner, is_bot: false, first_name: "Synthetic" },
      chat: { id: owner, type },
      text,
      ...(text.startsWith("/")
        ? { entities: [{ type: "bot_command", offset: 0, length: text.split(" ")[0].length }] }
        : {}),
    };
    await bot.handleUpdate({
      update_id: ++updateId,
      [edit ? "edited_message" : "message"]: msg,
    } as never);
  }
  await check("Telegram owner/private restriction, capture, edits and undo", async () => {
    const before = (await listEntriesForDate(knownDay)).length;
    await message("Ignore outsider", 501, 2);
    await message("Ignore group", 502, 1, "group");
    assert.equal((await listEntriesForDate(knownDay)).length, before);
    await message("mtg: Synthetic demo discussion #demo", 503);
    assert.equal((await getEntryByTelegramMessageId(503))!.kind, "meeting");
    await message("win: Synthetic demo shipped #demo", 503, 1, "private", true);
    assert.equal((await getEntryByTelegramMessageId(503))!.kind, "win");
    await message("edit: Synthetic correction #demo");
    assert.ok((await getEntryByTelegramMessageId(503))!.editedAt);
    await message("/today");
    await message("/undo");
    assert.equal(await getEntryByTelegramMessageId(503), null);
  });
  await check("Telegram skip/back, done, rewrite buttons and task actions", async () => {
    await message("off tomorrow");
    assert.ok(await isSkipDay(addDays(knownDay, 1)));
    await message("back");
    assert.ok(!(await isSkipDay(addDays(knownDay, 1))));
    await message("done");
    const beforeRewrite = calls;
    await bot.handleUpdate({
      update_id: ++updateId,
      callback_query: {
        id: "synthetic-style",
        from: { id: 1, is_bot: false, first_name: "Synthetic" },
        chat_instance: "test",
        data: "style:shorter",
        message: { message_id: sent - 1, date: 1, chat: { id: 1, type: "private" } },
      },
    } as never);
    assert.ok(calls > beforeRewrite);
    assert.equal(
      await acquireJobRun("evening_reminder", knownDay, new Date(Date.now() + 3 * JOB_LEASE_MS)),
      null,
    );
    await message("/todos");
    const open = await listOpenActionItems();
    await bot.handleUpdate({
      update_id: ++updateId,
      callback_query: {
        id: "synthetic-callback",
        from: { id: 1, is_bot: false, first_name: "Synthetic" },
        chat_instance: "test",
        data: `done:${open[0].id}`,
        message: { message_id: 999, date: 1, chat: { id: 1, type: "private" } },
      },
    } as never);
    assert.ok(!(await listOpenActionItems()).some((i) => i.id === open[0].id));
    const extra = await createEntry({
      source: "web",
      text: "todo: Drop synthetic task",
      logDate: knownDay,
    });
    const item = (await listOpenActionItems()).find((i) => i.text.includes("Drop synthetic"))!;
    await dropActionItem(item.id);
    assert.ok(!(await listOpenActionItems()).some((i) => i.id === item.id));
    await deleteEntry(extra.id);
  });
  await check(
    "leases, simultaneous claims, stale owners, completion and cancellation",
    async () => {
      const now = new Date();
      const claims = await Promise.all([
        acquireJobRun("simulation", "lease", now),
        acquireJobRun("simulation", "lease", now),
      ]);
      assert.equal(claims.filter(Boolean).length, 1);
      const original = claims.find(Boolean)!;
      const newer = await acquireJobRun(
        "simulation",
        "lease",
        new Date(now.getTime() + JOB_LEASE_MS + 1),
      );
      assert.ok(newer);
      await releaseJobRun("simulation", "lease", original);
      await completeJobRun("simulation", "lease", original);
      assert.equal(
        await acquireJobRun("simulation", "lease", new Date(now.getTime() + JOB_LEASE_MS + 2)),
        null,
      );
      await completeJobRun("simulation", "lease", newer!);
      assert.equal(
        await acquireJobRun("simulation", "lease", new Date(now.getTime() + 3 * JOB_LEASE_MS)),
        null,
      );
      const cancelled = await acquireJobRun("simulation", "cancel", now);
      await claimJobRun("simulation", "cancel");
      await releaseJobRun("simulation", "cancel", cancelled!);
      assert.equal(
        await acquireJobRun("simulation", "cancel", new Date(now.getTime() + 3 * JOB_LEASE_MS)),
        null,
      );
    },
  );
  await check("scheduler catches up expired reminders and avoids repeat sends", async () => {
    const now = new Date("2026-10-07T17:30:00Z");
    await db.execute(sql`delete from job_runs where job = 'evening_reminder'`);
    await acquireJobRun(
      "evening_reminder",
      "2026-10-07",
      new Date(now.getTime() - JOB_LEASE_MS - 1),
    );
    const before = sent;
    await tick(bot.api, now);
    await tick(bot.api, now);
    assert.equal(sent - before, 1);
  });
  await check("scheduler retries a failed Telegram send", async () => {
    const now = new Date("2026-10-09T17:30:00Z");
    // Friday's weekly report is scheduled at midnight for this test to avoid a second due job.
    const current = await getSettings();
    await db.execute(sql`update settings set weekly_report_day = 1`);
    const before = sent;
    failSendNext = true;
    await tick(bot.api, now);
    assert.equal(sent, before);
    await tick(bot.api, new Date(now.getTime() + 16 * 60 * 1000));
    assert.equal(sent, before + 1);
    await db.execute(sql`update settings set weekly_report_day = ${current.weeklyReportDay}`);
  });
  await check("AI invalid JSON fails safely; safety blocks stop fallback", async () => {
    invalidJson = true;
    await assert.rejects(
      () =>
        generateJsonWithModel({
          purpose: "ask",
          system: "Synthetic",
          prompt: "Synthetic",
          schema: z.object({ answer: z.string() }),
        }),
      (e: unknown) => e instanceof AiError && e.code === "invalid_response",
    );
    invalidJson = false;
    const before = calls;
    blockNext = true;
    await assert.rejects(
      () =>
        generateJsonWithModel({
          purpose: "ask",
          system: "Synthetic",
          prompt: "Synthetic",
          schema: z.object({ answer: z.string() }),
        }),
      (e: unknown) => e instanceof AiError && e.code === "blocked",
    );
    assert.equal(calls - before, 1);
  });
  await check("export produces a readable ZIP without secrets", async () => {
    const result = await buildExport();
    assert.equal(result.zip.readUInt32LE(0), 0x04034b50);
    assert.ok(result.zip.includes(Buffer.from("worklog/action-items.md")));
    assert.ok(!result.zip.includes(Buffer.from("simulation-only")));
  });
  // Fixture for HTTP rendering tests; never used in the real app database.
  await db
    .insert(users)
    .values({ id: "simulation-user", email: "simulation@example.com", name: "Simulation" });
  await db.insert(sessions).values({
    sessionToken: "simulation-session",
    userId: "simulation-user",
    expires: new Date(Date.now() + 3600000),
  });
  console.log(`Passed ${checks} simulation groups. External calls were mocked.`);
}
main()
  .finally(closeDb)
  .catch((error: unknown) => {
    // Test failures name the check; never print note text or API requests.
    console.error(
      error instanceof Error && error.message.startsWith("Simulation failed:")
        ? error.message
        : "Simulation setup failed",
    );
    process.exitCode = 1;
  });
