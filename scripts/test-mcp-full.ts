// Exercises every tool through the official MCP client. AI calls are synthetic.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { getDb, closeDb } from "@/db/client";
import { actionItems, entries } from "@/db/schema";
import { addDays, todayLogDate } from "@/lib/dates";
import { createWorklogMcpServer } from "@/mcp/server";
import { WORKLOG_TOOL_NAMES } from "@/mcp/catalog";

if (
  !process.env.DATABASE_URL ||
  new URL(process.env.DATABASE_URL).pathname !== "/worklog_mcp_full_test"
)
  throw new Error("Disposable worklog_mcp_full_test database required.");
Object.assign(process.env, {
  AUTH_URL: "https://worklog.example.test",
  APP_TIMEZONE: "America/Edmonton",
  GEMINI_API_KEY: "synthetic-only",
  GEMINI_MODELS: "gemini-full-test",
});
const db = getDb();
const server = createWorklogMcpServer();
const client = new Client({ name: "full-worklog-check", version: "1.0.0" });
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
const called = new Set<string>();
let aiCalls = 0;
let stage = "setup";
const originalFetch = globalThis.fetch;
function sample(schema: Record<string, unknown>, field = ""): unknown {
  if (schema.type === "object")
    return Object.fromEntries(
      Object.entries(schema.properties as Record<string, Record<string, unknown>>).map(
        ([key, value]) => [key, sample(value, key)],
      ),
    );
  if (schema.type === "array")
    return field === "sourceDates"
      ? [todayLogDate("America/Edmonton")]
      : [sample(schema.items as Record<string, unknown>, field)];
  if (schema.type === "number" || schema.type === "integer") return 1;
  if (schema.type === "boolean") return true;
  if (field === "project") return "fulltest";
  if (field === "title") return "Done";
  return "Client A completed the synthetic quartz release";
}
globalThis.fetch = async (_input, init) => {
  aiCalls++;
  const body = JSON.parse(String(init?.body));
  const prompt = JSON.stringify(body);
  assert(!prompt.includes("SecretExampleCorp"), "privacy term redacted before Gemini");
  assert(!prompt.includes("example.person@example.com"), "email redacted before Gemini");
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ text: JSON.stringify(sample(body.generationConfig.responseJsonSchema)) }],
          },
          finishReason: "STOP",
        },
      ],
    }),
    { headers: { "Content-Type": "application/json" } },
  );
};
const data = (result: unknown) =>
  (result as { structuredContent: Record<string, unknown> }).structuredContent;
async function call(name: string, args: Record<string, unknown> = {}) {
  stage = name;
  called.add(name);
  const result = await client.callTool({ name, arguments: args });
  assert(!result.isError, `${name} must succeed`);
  return data(result);
}
async function bad(name: string, args: Record<string, unknown>) {
  stage = `invalid ${name}`;
  assert((await client.callTool({ name, arguments: args })).isError);
}
async function main() {
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await db.execute(
    sql`truncate entries, action_items, daily_logs, reports, settings, privacy_terms, ai_runs, skip_days cascade`,
  );
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const tools = await client.listTools();
  assert.deepEqual(
    tools.tools.map((tool) => tool.name),
    [...WORKLOG_TOOL_NAMES],
  );
  assert.equal(tools.tools.length, 35);
  const today = todayLogDate("America/Edmonton");
  const oldDay = addDays(today, -90);
  assert.equal((await call("get_last_entry")).last_entry, null);
  assert.equal((await call("get_daily_log", { log_date: today })).daily_log, null);
  const old = await call("add_entry", {
    request_id: randomUUID(),
    text: "Old fulltest note #fulltest",
    client: "Codex",
    log_date: oldDay,
  });
  const longText =
    `SecretExampleCorp shipped quartz for example.person@example.com #fulltest ${"synthetic ".repeat(70)}`.trim();
  const saved = await call("add_entry", {
    request_id: randomUUID(),
    text: longText,
    polished_text: "Approved quartz release #fulltest",
    client: "Codex",
    log_date: oldDay,
  });
  const last = (await call("get_last_entry")).last_entry as Record<string, unknown>;
  assert.equal(last.entry_id, saved.entry_id);
  assert.equal(last.log_date, oldDay);
  assert.equal(last.saved_date, today);
  assert(!JSON.stringify(last).includes("SecretExampleCorp"));
  const detail = (await call("get_entry", { entry_id: saved.entry_id })).entry as Record<
    string,
    unknown
  >;
  assert.equal(detail.rawText, longText);
  assert.equal(detail.polishedText, "Approved quartz release #fulltest");
  await call("update_entry", { entry_id: saved.entry_id, log_date: today, kind: "win" });
  const [refiled] = await db
    .select()
    .from(entries)
    .where(eq(entries.id, String(saved.entry_id)));
  assert.equal(refiled.polishedText, "Approved quartz release #fulltest");
  assert.equal(refiled.logDate, today);
  assert.equal(refiled.kind, "win");
  const history = await call("list_entries", { all_dates: true, limit: 1 });
  assert.equal(history.has_more, true);
  const nextPage = await call("list_entries", { all_dates: true, limit: 1, page: 2 });
  assert.equal((nextPage.entries as unknown[]).length, 1);
  const preview = (history.entries as Record<string, unknown>[])[0];
  assert.equal(preview.text_truncated, true);
  const full = await call("list_entries", { all_dates: true, limit: 1, include_text: true });
  assert.equal((full.entries as Record<string, unknown>[])[0].text, longText);
  await bad("list_entries", { all_dates: true, from_date: oldDay });
  await bad("update_entry", { entry_id: saved.entry_id });
  await bad("update_entry", { entry_id: saved.entry_id, log_date: addDays(today, 1) });
  const overview = await call("get_overview");
  assert.equal((overview.entries as Record<string, unknown>).total, 2);
  assert.equal((await call("list_projects")).total, 1);
  assert((await call("search", { query: "quartz", project: "fulltest" })).hits);
  const taskEntry = await call("add_entry", {
    request_id: randomUUID(),
    text: "Prepare quartz release #fulltest",
    client: "Codex",
    kind: "todo",
    log_date: addDays(today, -1),
  });
  const tasks = (await call("list_todos")).todos as { todo_id: string; entry_id: string }[];
  const task = tasks.find((row) => row.entry_id === taskEntry.entry_id)!;
  assert(task);
  await call("edit_todo", {
    todo_id: task.todo_id,
    text: "Updated quartz checklist #fulltest",
    due_date: addDays(today, 3),
    remind_at: new Date(Date.now() + 86400000).toISOString(),
  });
  await call("update_entry", { entry_id: taskEntry.entry_id, log_date: addDays(today, -2) });
  const [editedTask] = await db.select().from(actionItems).where(eq(actionItems.id, task.todo_id));
  assert.equal(editedTask.dueDate, addDays(today, 3));
  assert.equal(editedTask.text, "Updated quartz checklist #fulltest");
  await call("update_todo", { todo_id: task.todo_id, action: "done" });
  await call("update_todo", { todo_id: task.todo_id, action: "reopen" });
  await call("update_todo", { todo_id: task.todo_id, action: "drop" });
  await call("update_todo", { todo_id: task.todo_id, action: "reopen" });
  assert.equal(
    (await call("list_todos")).todos && (await db.select().from(actionItems))[0].doneAt,
    null,
  );
  const settingsBefore = (await call("get_settings")).settings as Record<string, unknown>;
  const settingsAfter = (
    await call("update_settings", { writingStyle: "Brief factual bullets", skipWeekends: false })
  ).settings as Record<string, unknown>;
  assert.equal(settingsAfter.reminderTime, settingsBefore.reminderTime);
  assert.equal(settingsAfter.writingStyle, "Brief factual bullets");
  await bad("update_settings", { GEMINI_API_KEY: "not-allowed" });
  await call("add_days_off", { dates: [today, addDays(today, 1)], reason: "Synthetic day off" });
  assert.equal((await call("list_days_off")).has_more, false);
  await call("remove_day_off", { date: addDays(today, 1) });
  await call("save_privacy_term", { term: "SecretExampleCorp", replacement: "Client A" });
  const terms = (await call("list_privacy_terms")).privacy_terms as { id: string }[];
  assert.equal(terms.length, 1);
  assert.equal(aiCalls, 0, "manual journal operations do not make AI calls");
  await call("save_daily_log", {
    log_date: oldDay,
    content_md: "# Manual summary\n" + "synthetic ".repeat(60),
  });
  const dailyList = (await call("list_daily_logs")).daily_logs as Record<string, unknown>[];
  assert.equal(dailyList[0].content_truncated, true);
  assert.equal((await call("get_daily_log", { log_date: oldDay })).stale, false);
  await call("approve_daily_log", { log_date: oldDay });
  await bad("generate_daily_log", { log_date: oldDay });
  assert.equal(aiCalls, 0);
  const beforeAI = await db
    .select({ id: entries.id, raw: entries.rawText })
    .from(entries)
    .orderBy(entries.id);
  await call("generate_daily_log", { log_date: today });
  await call("generate_daily_log", { log_date: oldDay, overwrite_protected: true });
  const manual = await call("save_report", {
    type: "weekly",
    period_start: addDays(today, -98),
    period_end: addDays(today, -92),
    content_md: "# Manual report\n" + "synthetic ".repeat(60),
    status: "approved",
  });
  assert((await call("get_report", { report_id: manual.report_id })).report);
  await call("save_report", {
    report_id: manual.report_id,
    content_md: "Updated user-approved manual report",
  });
  await call("save_report", { report_id: manual.report_id, content_md: "synthetic ".repeat(60) });
  const reportList = (await call("list_reports", { type: "weekly" })).reports as Record<
    string,
    unknown
  >[];
  assert.equal(reportList[0].content_truncated, true);
  for (const type of ["standup", "weekly", "monthly", "review"]) {
    const args =
      type === "review"
        ? { type, from_date: addDays(today, -120), to_date: today }
        : { type, date: today };
    let result = await call("generate_report", args);
    if (result.status === "needs_daily_logs") {
      for (const log_date of result.dates as string[])
        await call("generate_daily_log", { log_date });
      result = await call("generate_report", args);
    }
    assert.equal(result.status, "generated");
  }
  await call("rewrite_content", {
    target: "report",
    report_id: manual.report_id,
    instruction: "Make it shorter",
  });
  await call("rewrite_content", {
    target: "daily_log",
    log_date: today,
    instruction: "Make it shorter",
  });
  const answer = await call("ask_log", {
    question: "What quartz work did I complete this month?",
    project: "fulltest",
  });
  assert(answer.answer);
  const usage = (await call("get_ai_usage", { days: 14 })).usage as Record<string, unknown>;
  assert(Number(usage.total) > 0);
  assert.equal((await call("get_export_link")).requires_browser_sign_in, true);
  const afterAI = await db
    .select({ id: entries.id, raw: entries.rawText })
    .from(entries)
    .orderBy(entries.id);
  assert.deepEqual(afterAI, beforeAI, "AI operations never overwrite raw entries");
  await call("delete_privacy_term", { term_id: terms[0].id });
  await call("delete_report", { report_id: manual.report_id });
  await call("delete_daily_log", { log_date: oldDay });
  await call("delete_entry", { entry_id: old.entry_id });
  assert.equal((await call("get_daily_log", { log_date: oldDay })).daily_log, null);
  assert.deepEqual(
    [...called].sort(),
    [...WORKLOG_TOOL_NAMES].sort(),
    "every exposed tool exercised",
  );
  const restrictedServer = createWorklogMcpServer({ access: "capture" });
  const restrictedClient = new Client({ name: "capture-only-check", version: "1.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  try {
    await restrictedServer.connect(st);
    await restrictedClient.connect(ct);
    assert.deepEqual(
      (await restrictedClient.listTools()).tools.map((tool) => tool.name),
      ["add_entry"],
    );
    assert((await restrictedClient.callTool({ name: "get_last_entry", arguments: {} })).isError);
    assert(
      (
        await restrictedClient.callTool({
          name: "update_settings",
          arguments: { skipWeekends: true },
        })
      ).isError,
    );
  } finally {
    await restrictedClient.close();
    await restrictedServer.close();
  }
  console.log(
    `PASS: all ${called.size} MCP tools, empty/latest/backdated entries, complete history/previews, partial edits, task deadline/reopen consistency, settings, days off, privacy CRUD, manual and AI summaries/reports, search/Ask, usage/export, raw-note preservation, privacy filtering, and capture-only restrictions. AI calls mocked.`,
  );
}
void main()
  .catch((error: unknown) => {
    if (error instanceof Error)
      console.error(
        error.stack
          ?.split("\n")
          .filter((line) => line.trim().startsWith("at "))
          .slice(0, 2)
          .join("\n"),
      );
    console.error(`Full MCP checks failed at ${stage}; private content suppressed.`);
    process.exitCode = 1;
  })
  .finally(async () => {
    globalThis.fetch = originalFetch;
    await client.close();
    await server.close();
    await closeDb();
  });
