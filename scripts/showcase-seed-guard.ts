// Safety guard for the fictional showcase/demo seed.
// The seed only runs when explicitly enabled and only against the exact
// disposable demo database on loopback. It never targets the personal journal.

export const SHOWCASE_SEED_FLAG = "WORKLOG_SHOWCASE_SEED";
export const SHOWCASE_DEMO_DATABASE = "worklog_showcase_demo";

export function assertShowcaseSeedTarget(input: {
  flag: string | undefined;
  databaseUrl: string | undefined;
}): string {
  if (input.flag !== "1") {
    throw new Error(
      `Refusing to seed: set ${SHOWCASE_SEED_FLAG}=1 to confirm this is the disposable showcase database.`,
    );
  }
  if (!input.databaseUrl) {
    throw new Error("Refusing to seed: DATABASE_URL is not set.");
  }

  let url: URL;
  try {
    url = new URL(input.databaseUrl);
  } catch {
    throw new Error("Refusing to seed: DATABASE_URL is not a valid URL.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("Refusing to seed: DATABASE_URL must be a PostgreSQL URL.");
  }

  const host = url.hostname.toLowerCase();
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
    throw new Error(
      `Refusing to seed: host ${host} is not loopback. The showcase seed only targets a local disposable database.`,
    );
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (database !== SHOWCASE_DEMO_DATABASE) {
    throw new Error(
      `Refusing to seed: database "${database}" is not "${SHOWCASE_DEMO_DATABASE}".`,
    );
  }

  return database;
}
