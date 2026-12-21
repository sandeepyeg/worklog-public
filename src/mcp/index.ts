import "server-only";

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { closeDb } from "@/db/client";
import { env } from "@/lib/env";
import { createWorklogMcpServer } from "./server";

const server = createWorklogMcpServer();
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await server.close();
  await closeDb();
}
// The SDK transport does not close on stdin EOF. SSH clients can disconnect
// without a signal; release the database pool so the temporary container exits.
process.stdin.once("end", () => void stop());
process.once("SIGINT", () => void stop());
process.once("SIGTERM", () => void stop());
server.server.onclose = () => void stop();

async function main() {
  env.core();
  env.mcp();
  await server.connect(new StdioServerTransport());
}
void main().catch(async () => {
  console.error(
    "Worklog MCP could not start. Check DATABASE_URL and AUTH_URL in the local environment.",
  );
  process.exitCode = 1;
  await stop();
});
