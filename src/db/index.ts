import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// NOTE: DATABASE_URL is intentionally optional at import time.
// Platforms like Vercel build without it — the app must still compile,
// and every call site handles a missing database gracefully
// (scan history is simply disabled until DATABASE_URL is configured).
const databaseUrl = process.env.DATABASE_URL;

type Db = ReturnType<typeof drizzle>;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: Db;
};

function missingDbError(): Error {
  return new Error("DATABASE_URL is not configured — database features are disabled");
}

function createStubDb(): Db {
  // Any query attempt rejects with a catchable error.
  // All call sites wrap db usage in try/catch.
  const throwing = () => {
    throw missingDbError();
  };
  return new Proxy(
    {},
    {
      get: () => throwing,
    }
  ) as unknown as Db;
}

function getDb(): Db {
  if (globalForDb.__arenaNextJsPostgresqlDb) return globalForDb.__arenaNextJsPostgresqlDb;

  if (!databaseUrl) {
    globalForDb.__arenaNextJsPostgresqlDb = createStubDb();
    return globalForDb.__arenaNextJsPostgresqlDb;
  }

  const pool =
    globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
    });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }

  globalForDb.__arenaNextJsPostgresqlDb = drizzle(pool);
  return globalForDb.__arenaNextJsPostgresqlDb;
}

export const pool = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ??
    (globalForDb.__arenaNextJsPostgresqlPool = new Pool({ connectionString: databaseUrl })))
  : null;

export const db: Db = getDb();

export const isDbConfigured = Boolean(databaseUrl);
