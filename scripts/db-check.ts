// Connectivity check: prints the Postgres version and number of app tables.
// Usage: pnpm db:check
import { sql } from "drizzle-orm";

import { closeDb, getDb } from "@/db/client";

async function main() {
  const db = getDb();
  const [{ version }] = await db.execute<{ version: string }>(
    sql`select current_setting('server_version') as version`,
  );
  const [{ count }] = await db.execute<{ count: number }>(
    sql`select count(*)::int as count from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'`,
  );
  console.log(`Connected. Postgres ${version} · ${count} tables in "public"`);
}

main()
  .catch((error: unknown) => {
    // Print the error class/code only; driver messages can echo connection details.
    const code = (error as { code?: string }).code;
    console.error(`Database check failed${code ? ` (${code})` : ""}.`);
    if (error instanceof Error && error.message.startsWith("Invalid or missing environment")) {
      console.error(error.message);
    }
    process.exitCode = 1;
  })
  .finally(closeDb);
