import { WORKLOG_TOOL_NAMES } from "../src/mcp/catalog";
// Real stdio MCP client against a disposable database. Never targets the journal.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { getDb, closeDb } from "@/db/client";
import { entries, actionItems, settings } from "@/db/schema";
import { listEntriesForDate, updateEntryText } from "@/server/services/entries";
import { todayLogDate, addDays } from "@/lib/dates";
import { buildExport } from "@/server/export/export";

const url = process.env.DATABASE_URL;
if (!url || new URL(url).pathname !== "/worklog_mcp_test") {
  throw new Error("DATABASE_URL must point to a disposable worklog_mcp_test database.");
}
process.env.AUTH_URL = "https://worklog.example.test";
process.env.APP_TIMEZONE = "America/Edmonton";
const db = getDb();
const clients: Client[] = [];
let temp: string | undefined;
let stderr = "";
async function connect(envFile: string) {
  const client = new Client({ name: "worklog-integration-check", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("scripts/run-mcp.mjs"), envFile],
    cwd: tmpdir(), // Absolute launcher must work outside the repository.
    env: { PATH: process.env.PATH ?? "" },
    stderr: "pipe",
  });
  transport.stderr?.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  clients.push(client);
  await client.connect(transport);
  return client;
}
const data = (result: unknown) =>
  (result as { structuredContent: Record<string, unknown> }).structuredContent;
async function main() {
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await db.execute(sql`truncate table entries, action_items, settings cascade`);
  // The setting overrides APP_TIMEZONE. Pacific/Kiritimati is already tomorrow
  // for much of Edmonton's day, catching accidental use of the machine timezone.
  await db.insert(settings).values({ timezone: "Pacific/Kiritimati" });
  const today = todayLogDate("Pacific/Kiritimati");
  temp = await mkdtemp(join(tmpdir(), "worklog-mcp-"));
  const envFile = join(temp, ".env");
  await writeFile(
    envFile,
    `DATABASE_URL=${url}\nAUTH_URL=https://worklog.example.test\nAPP_TIMEZONE=America/Edmonton\n`,
    { mode: 0o600 },
  );
  const client = await connect(envFile);
  const tools = await client.listTools();
  assert.deepEqual(
    tools.tools.map((t) => t.name),
    [...WORKLOG_TOOL_NAMES],
    "journal management tool surface",
  );
  assert.equal(tools.tools[0].annotations?.idempotentHint, true);
  const input = {
    request_id: randomUUID(),
    text: "todo: documented a future idea without scheduling it",
    client: "Codex",
    projects: ["Worklog"],
    source_url: "https://github.com/example/worklog/pull/1",
  };
  const call = (args: Record<string, unknown>) =>
    client.callTool({ name: "add_entry", arguments: args });
  const saved = await call(input);
  assert(!saved.isError);
  const receipt = saved.structuredContent as { entry_id: string; log_date: string; url: string };
  assert.equal(receipt.log_date, today);
  assert.equal(receipt.url, `https://worklog.example.test/today?date=${today}`);
  const day = await listEntriesForDate(today);
  assert.equal(day.length, 1);
  assert.equal(day[0].source, "mcp");
  assert.equal(day[0].sourceClient, "Codex");
  assert.equal(day[0].sourceUrl, input.source_url);
  assert.equal(day[0].kind, "note");
  assert.equal(day[0].rawText, `${input.text}\n\n#worklog`);
  assert.deepEqual(day[0].tags, ["worklog"]);
  assert.equal((await db.select().from(actionItems)).length, 0, "no accidental reminder");
  const duplicates = await Promise.all(Array.from({ length: 8 }, () => call(input)));
  for (const retry of duplicates) assert.deepEqual(retry.structuredContent, receipt);
  assert.equal((await db.select().from(entries)).length, 1);
  assert((await call({ ...input, text: "Different work" })).isError, "conflicting UUID rejected");
  const concurrent = { ...input, request_id: randomUUID(), text: "Concurrent new capture" };
  const concurrentResults = await Promise.all(Array.from({ length: 8 }, () => call(concurrent)));
  for (const result of concurrentResults) assert(!result.isError);
  assert.equal((await db.select().from(entries)).length, 2, "concurrent first writes deduplicated");
  const competing = { ...input, request_id: randomUUID() };
  const competition = await Promise.all([
    call({ ...competing, text: "First contender" }),
    call({ ...competing, text: "Second contender" }),
  ]);
  assert.equal(
    competition.filter((r) => !r.isError).length,
    1,
    "exactly one conflicting write wins",
  );
  assert.equal((await db.select().from(entries)).length, 3);
  await updateEntryText(receipt.entry_id, "User's corrected summary #worklog");
  assert.deepEqual(
    (await call(input)).structuredContent,
    receipt,
    "retry preserves later user edits",
  );
  const [edited] = await db.select().from(entries).where(eq(entries.id, receipt.entry_id));
  assert.equal(edited.rawText, "User's corrected summary #worklog");
  await client.close();
  const restarted = await connect(envFile);
  assert.deepEqual(
    (await restarted.callTool({ name: "add_entry", arguments: input })).structuredContent,
    receipt,
    "retries survive process restarts",
  );
  const capture = (changes: Record<string, unknown>) =>
    restarted.callTool({
      name: "add_entry",
      arguments: { ...input, request_id: randomUUID(), ...changes },
    });
  for (const changes of [
    { text: "" },
    { text: "a".repeat(8001) },
    { text: "a".repeat(8000), projects: ["worklog"] },
    { log_date: "2026-02-30" },
    { log_date: addDays(today, 1) },
    { kind: "unknown" },
    { request_id: "invalid" },
    { projects: ["bad tag"] },
    { source_url: "javascript:alert(1)" },
    { source_url: "https://user:secret@example.test" },
    { unknown_field: "unexpected" },
  ])
    assert((await capture(changes)).isError, "invalid capture rejected");
  assert.equal((await db.select().from(entries)).length, 3, "invalid captures never write");
  const pastDay = addDays(today, -2);
  assert(
    !(
      await capture({
        log_date: pastDay,
        text: "Prepare release checklist by friday",
        kind: "todo",
      })
    ).isError,
  );
  const todos = await db.select().from(actionItems);
  assert.equal(todos.length, 1);
  assert.equal((await listEntriesForDate(pastDay))[0].kind, "todo");
  const manage = (name: string, args: Record<string, unknown>) =>
    restarted.callTool({ name, arguments: args });
  const found = await manage("list_entries", { from_date: pastDay, kind: "todo" });
  assert(!found.isError);
  assert.equal((data(found).entries as unknown[]).length, 1);
  assert(
    (await manage("list_entries", { from_date: "2026-01-01", to_date: "2026-12-31" })).isError,
  );
  const listed = await manage("list_todos", {});
  const todo = (data(listed).todos as { todo_id: string; entry_id: string }[])[0];
  assert(todo.todo_id && todo.entry_id);
  assert(
    !(
      await manage("update_entry", {
        entry_id: todo.entry_id,
        text: "Updated release checklist by 2026-12-15",
      })
    ).isError,
  );
  const [changedTodo] = await db.select().from(actionItems).where(eq(actionItems.id, todo.todo_id));
  assert.equal(changedTodo.dueDate, "2026-12-15");
  assert(!(await manage("update_todo", { todo_id: todo.todo_id, action: "snooze" })).isError);
  const [snoozed] = await db.select().from(actionItems).where(eq(actionItems.id, todo.todo_id));
  assert(snoozed.remindAt && snoozed.remindAt.getTime() > Date.now() + 6 * 86400000);
  assert(!(await manage("update_todo", { todo_id: todo.todo_id, action: "done" })).isError);
  assert(
    !(await manage("update_todo", { todo_id: todo.todo_id, action: "done" })).isError,
    "completion retry",
  );
  assert(
    (await manage("update_todo", { todo_id: todo.todo_id, action: "snooze" })).isError,
    "closed tasks remain closed",
  );
  const closedList = await manage("list_todos", { status: "done" });
  assert.equal((data(closedList).todos as unknown[]).length, 1);
  assert(
    !(
      await manage("update_entry", {
        entry_id: receipt.entry_id,
        text: "Shipped MCP #worklog",
        kind: "win",
      })
    ).isError,
  );
  const [win] = await db.select().from(entries).where(eq(entries.id, receipt.entry_id));
  assert.equal(win.kind, "win");
  assert((await manage("update_entry", { entry_id: randomUUID(), text: "Unknown note" })).isError);
  const deleted = await manage("delete_entry", { entry_id: receipt.entry_id });
  assert.equal(data(deleted).deleted, true);
  assert.equal(
    data(await manage("delete_entry", { entry_id: receipt.entry_id })).already_absent,
    true,
  );
  const exportFile = await buildExport();
  assert(exportFile.zip.length > 0, "MCP entries included in ordinary export");
  await db.execute(sql`alter table entries rename to entries_unavailable`);
  try {
    const failed = await capture({ text: "private synthetic text must never escape in an error" });
    assert(failed.isError);
    const output = JSON.stringify(failed);
    assert(!output.includes("private synthetic"));
    assert(!output.includes("postgres"));
    assert(!output.includes(url!));
  } finally {
    await db.execute(sql`alter table entries_unavailable rename to entries`);
  }
  assert.equal(stderr, "", "stdout protocol is clean and stderr contains no notes or secrets");
  console.log(
    "PASS: real stdio discovery/capture, timezone, provenance, tags, concurrent retries/conflicts, restart recovery, user edits, validation, to-dos, export, and safe database errors.",
  );
}
void main()
  .catch(() => {
    console.error(
      "MCP integration checks failed (details suppressed to protect database credentials and note text).",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await closeDb();
    if (temp) await rm(temp, { recursive: true, force: true });
  });
