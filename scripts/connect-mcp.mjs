// Register absolute paths, without putting database credentials in Codex config.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { accessSync } from "node:fs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const launcher = resolve(root, "scripts/run-mcp.mjs");
try {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  let command = process.execPath;
  let launchArgs = [launcher];
  if (args.length) {
    if (
      args.length !== 4 ||
      args[0] !== "--ssh" ||
      args[2] !== "--remote-path" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(args[1]) ||
      !/^\/[a-zA-Z0-9/_.-]+$/.test(args[3])
    )
      throw new Error("Invalid SSH options");
    command = "/usr/bin/ssh";
    launchArgs = [
      "-T",
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=10",
      args[1],
      "sh",
      `${args[3]}/scripts/run-mcp-remote.sh`,
    ];
  } else {
    accessSync(resolve(root, ".env"));
  }
  const existing = spawnSync("codex", ["mcp", "get", "worklog", "--json"], { encoding: "utf8" });
  if (existing.error) throw new Error("Codex CLI unavailable");
  if (existing.status === 0) {
    const config = JSON.parse(existing.stdout);
    if (
      config.transport?.command !== command ||
      JSON.stringify(config.transport?.args) !== JSON.stringify(launchArgs) ||
      config.enabled === false
    ) {
      throw new Error("Existing configuration differs");
    }
  } else {
    const added = spawnSync("codex", ["mcp", "add", "worklog", "--", command, ...launchArgs], {
      encoding: "utf8",
    });
    if (added.status !== 0) throw new Error("Registration failed");
  }
  console.log(
    "Worklog MCP registered in Codex. Restart Codex or open a new chat to load add_entry. Ask: Log the work we completed under #worklog.",
  );
} catch {
  console.error(
    "Could not register Worklog MCP. Check the Codex CLI, .env, or SSH options. If a different worklog server is already registered, inspect it with codex mcp get worklog before changing it.",
  );
  process.exitCode = 1;
}
