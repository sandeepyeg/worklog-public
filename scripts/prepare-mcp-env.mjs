import "server-only";
import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { parseEnv } from "node:util";
import { resolve } from "node:path";

// Extract only Worklog/AI settings needed by the tools; no Telegram or browser-auth secrets.
try {
  const root = resolve(process.argv[2] ?? resolve(import.meta.dirname, ".."));
  const source = parseEnv(readFileSync(resolve(root, ".env"), "utf8"));
  if (!source.DATABASE_URL || !source.AUTH_URL) throw new Error("Missing capture configuration");
  const selected = [
    "DATABASE_URL",
    "AUTH_URL",
    "APP_TIMEZONE",
    "GEMINI_API_KEY",
    "GEMINI_MODELS",
    "GEMINI_MODEL",
  ].filter((key) => source[key]);
  if (selected.some((key) => /[\r\n]/.test(source[key]))) throw new Error("Multiline value");
  const target = resolve(root, ".env.mcp");
  writeFileSync(target, selected.map((key) => `${key}=${source[key]}`).join("\n") + "\n", {
    mode: 0o600,
  });
  chmodSync(target, 0o600);
  console.log(
    "Prepared owner-only .env.mcp with database, web URL, timezone, and any configured AI-generation settings.",
  );
} catch {
  console.error(
    "Could not prepare MCP settings. Check .env and permissions; no values were logged.",
  );
  process.exitCode = 1;
}
