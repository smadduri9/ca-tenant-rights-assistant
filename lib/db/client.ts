import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";

export type Database = ReturnType<typeof drizzle<typeof schema>>;

let cachedSql: ReturnType<typeof postgres> | null = null;
let cachedDb: Database | null = null;

/** True when a Postgres source of truth is configured. */
export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Lazily create and cache the Drizzle client. Callers should guard with
 * hasDatabase() first; this throws if DATABASE_URL is not configured.
 */
export function getDb(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set; cannot use the Postgres backend.");
  }
  if (!cachedDb) {
    cachedSql = postgres(url, { max: 5 });
    cachedDb = drizzle(cachedSql, { schema });
  }
  return cachedDb;
}

/** Raw postgres-js client (used by ingestion scripts for bulk operations). */
export function getSql(): ReturnType<typeof postgres> {
  getDb();
  return cachedSql as ReturnType<typeof postgres>;
}

/** Close the pooled connection (used by one-shot scripts so the process exits). */
export async function closeDb(): Promise<void> {
  if (cachedSql) {
    await cachedSql.end({ timeout: 5 });
    cachedSql = null;
    cachedDb = null;
  }
}
