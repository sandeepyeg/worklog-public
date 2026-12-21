import { WORKLOG_TOOL_NAMES } from "../src/mcp/catalog";
// Real Streamable HTTP client, bearer authentication, and disposable persistence.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { entries, loginLimits, mcpTokens, users } from "@/db/schema";
import { handleMcpHttp } from "@/mcp/http";
import { createMcpToken, listMcpTokens, revokeMcpToken } from "@/server/services/mcp-tokens";

if (
  !process.env.DATABASE_URL ||
  new URL(process.env.DATABASE_URL).pathname !== "/worklog_mcp_http_test"
)
  throw new Error("Disposable worklog_mcp_http_test database required.");
Object.assign(process.env, {
  AUTH_SECRET: "mcp-http-test-only-secret-1234567890",
  AUTH_TRUST_HOST: "true",
  AUTH_GOOGLE_ID: "test-only",
  AUTH_GOOGLE_SECRET: "test-only",
  ALLOWED_EMAILS: "owner@example.invalid",
  APP_TIMEZONE: "America/Edmonton",
});
const db = getDb();
const clients: Client[] = [];
let base = "";
const server = createServer(async (req, res) => {
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers))
      if (value) headers.set(key, Array.isArray(value) ? value.join(",") : value);
    const init: RequestInit & { duplex?: string } = { method: req.method, headers };
    if (req.method === "POST") {
      init.body = Readable.toWeb(req) as ReadableStream;
      init.duplex = "half";
    }
    const result = await handleMcpHttp(new Request(new URL(req.url ?? "/api/mcp", base), init));
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    res.writeHead(500);
    res.end("Test server failed");
  }
});
async function connect(token: string) {
  const client = new Client({ name: "worklog-http-check", version: "1.0.0" });
  clients.push(client);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/api/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}
async function main() {
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await db.execute(sql`truncate mcp_tokens, login_limits, entries, action_items, "user" cascade`);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}`;
  process.env.AUTH_URL = base;
  const ownerId = randomUUID();
  const otherId = randomUUID();
  await db.insert(users).values([
    { id: ownerId, email: "owner@example.invalid" },
    { id: otherId, email: "other@example.invalid" },
  ]);
  const full = await createMcpToken(ownerId, { name: "HTTP test", access: "full" });
  const capture = await createMcpToken(ownerId, { name: "Capture test", access: "capture" });
  const listed = await listMcpTokens(ownerId);
  assert.equal(listed.length, 2);
  assert(!JSON.stringify(listed).includes(full.token), "raw token never returned by listing");
  const [stored] = await db.select().from(mcpTokens).where(eq(mcpTokens.id, full.connection.id));
  assert.notEqual(stored.tokenHash, full.token);
  assert.match(stored.tokenHash, /^[a-f0-9]{64}$/);
  const headers = { Authorization: `Bearer ${full.token}` };
  const request = (init?: RequestInit) => fetch(`${base}/api/mcp`, init);
  assert.equal((await request()).status, 401);
  assert.equal(
    (await request({ headers: { Cookie: "authjs.session-token=browser-session" } })).status,
    401,
  );
  assert.equal(
    (await request({ headers: { Authorization: `Bearer wl_mcp_${"x".repeat(43)}` } })).status,
    401,
  );
  assert.equal(
    (await request({ headers: { ...headers, Origin: "https://attacker.invalid" } })).status,
    403,
  );
  assert.equal(
    (
      await handleMcpHttp(
        new Request(`${base}/api/mcp`, { headers: { ...headers, Host: "attacker.invalid" } }),
      )
    ).status,
    403,
  );
  assert.equal((await request({ headers })).status, 405);
  const client = await connect(full.token);
  assert.deepEqual(
    (await client.listTools()).tools.map((tool) => tool.name),
    [...WORKLOG_TOOL_NAMES],
  );
  const input = {
    request_id: randomUUID(),
    text: "Synthetic remote achievement",
    client: "Office Codex",
    kind: "win",
    projects: ["httptest"],
  };
  const saved = await client.callTool({ name: "add_entry", arguments: input });
  assert(!saved.isError);
  const receipt = saved.structuredContent as { entry_id: string; log_date: string };
  assert.deepEqual(
    (await client.callTool({ name: "add_entry", arguments: input })).structuredContent,
    saved.structuredContent,
  );
  assert.equal((await db.select().from(entries)).length, 1);
  const found = await client.callTool({
    name: "list_entries",
    arguments: { from_date: receipt.log_date, project: "httptest" },
  });
  assert(!found.isError);
  assert(
    !(
      await client.callTool({
        name: "update_entry",
        arguments: {
          entry_id: receipt.entry_id,
          text: "Updated synthetic remote achievement",
          kind: "win",
        },
      })
    ).isError,
  );
  const limited = await connect(capture.token);
  assert.deepEqual(
    (await limited.listTools()).tools.map((tool) => tool.name),
    ["add_entry"],
  );
  const forbidden = await limited.callTool({
    name: "delete_entry",
    arguments: { entry_id: receipt.entry_id },
  });
  assert(forbidden.isError, "capture-only token cannot call management tools");
  assert.equal(
    (await db.select().from(entries)).length,
    1,
    "restricted tool cannot mutate history",
  );
  const postHeaders = {
    ...headers,
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
  };
  assert.equal(
    (await request({ method: "POST", headers: postHeaders, body: "private invalid JSON" })).status,
    400,
  );
  assert.equal(
    (await request({ method: "POST", headers: postHeaders, body: "x".repeat(256 * 1024 + 1) }))
      .status,
    413,
  );
  await db
    .insert(loginLimits)
    .values({ bucket: `mcp:${full.connection.id}`, attempts: 300, windowStart: new Date() })
    .onConflictDoUpdate({
      target: loginLimits.bucket,
      set: { attempts: 300, windowStart: new Date() },
    });
  assert.equal((await request({ headers })).status, 429);
  await db
    .update(loginLimits)
    .set({ windowStart: new Date(Date.now() - 16 * 60000) })
    .where(eq(loginLimits.bucket, `mcp:${full.connection.id}`));
  assert.equal((await request({ headers })).status, 405, "expired quota resets");
  await db.update(users).set({ email: "removed@example.invalid" }).where(eq(users.id, ownerId));
  assert.equal((await request({ headers })).status, 401, "owner allowlist checked on each request");
  await db.update(users).set({ email: "owner@example.invalid" }).where(eq(users.id, ownerId));
  assert.equal(
    await revokeMcpToken(otherId, full.connection.id),
    false,
    "cannot revoke another owner's token",
  );
  assert(
    !(await client.callTool({ name: "delete_entry", arguments: { entry_id: receipt.entry_id } }))
      .isError,
  );
  assert(await revokeMcpToken(ownerId, full.connection.id));
  assert.equal(
    (await request({ headers })).status,
    401,
    "revocation applies to existing clients immediately",
  );
  await assert.rejects(() => client.listTools());
  console.log(
    "PASS: real HTTP MCP discovery/capture/read/edit/delete/retry, capture-only authorization, token hashing/ownership/revocation, owner allowlist, origin/host checks, body limits, malformed JSON, and persistent quotas.",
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
    console.error(
      "HTTP MCP checks failed; details suppressed to protect token and journal content.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all(clients.map((client) => client.close()));
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
  });
