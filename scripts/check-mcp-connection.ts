import { WORKLOG_TOOL_NAMES } from "../src/mcp/catalog";
// Test only the configured Worklog server. Synthetic entry is removed in finally.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
  const configured = spawnSync("codex", ["mcp", "get", "worklog", "--json"], { encoding: "utf8" });
  if (configured.status !== 0) throw new Error("Worklog not registered");
  const config = JSON.parse(configured.stdout) as {
    enabled: boolean;
    transport: { command: string; args: string[] };
  };
  assert(config.enabled);
  const transport = new StdioClientTransport({
    command: config.transport.command,
    args: config.transport.args,
    stderr: "pipe",
  });
  const client = new Client({ name: "worklog-connection-check", version: "1.0.0" });
  let entryId: string | undefined;
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((tool) => tool.name),
      [...WORKLOG_TOOL_NAMES],
    );
    const requestId = randomUUID();
    const project = `mcpcheck-${requestId}`;
    const input = {
      request_id: requestId,
      text: "Temporary MCP connection verification. Safe to delete.",
      client: "Codex",
      projects: [project],
    };
    const saved = await client.callTool({ name: "add_entry", arguments: input });
    assert(!saved.isError);
    const receipt = saved.structuredContent as { entry_id: string; log_date: string };
    entryId = receipt.entry_id;
    assert(entryId);
    const retry = await client.callTool({ name: "add_entry", arguments: input });
    assert(!retry.isError);
    assert.deepEqual(retry.structuredContent, saved.structuredContent);
    const found = await client.callTool({
      name: "list_entries",
      arguments: { from_date: receipt.log_date, project },
    });
    assert(!found.isError);
    assert.equal(
      (found.structuredContent as { entries: { entry_id: string }[] }).entries[0]?.entry_id,
      entryId,
    );
    const edited = await client.callTool({
      name: "update_entry",
      arguments: {
        entry_id: entryId,
        text: `Temporary verified MCP connection #${project}`,
        kind: "win",
      },
    });
    assert(!edited.isError);
    console.log(
      "PASS: configured Codex SSH connection, full-tool discovery, real journal save, retry, filtered read, and edit.",
    );
  } finally {
    if (entryId) {
      const deleted = await client.callTool({
        name: "delete_entry",
        arguments: { entry_id: entryId },
      });
      assert(!deleted.isError);
      assert((deleted.structuredContent as { deleted: boolean }).deleted);
      console.log(
        "PASS: temporary verification entry deleted; real journal entries were not modified.",
      );
    }
    await client.close();
  }
}
void main().catch(() => {
  console.error(
    "Configured MCP connection check failed. Details suppressed to protect journal content and configuration.",
  );
  process.exitCode = 1;
});
