import { hasDatabase } from "@/lib/db/client";
import { JsonAuthorityRepository } from "@/lib/legal/repository/json-repository";
import { PostgresAuthorityRepository } from "@/lib/legal/repository/postgres-repository";
import type { AuthorityRepository } from "@/lib/legal/repository/types";

let cached: AuthorityRepository | null = null;

/**
 * Select the authority backend by environment: Postgres when DATABASE_URL is
 * configured, otherwise the offline JSON data. Mirrors the
 * Upstash-vs-in-memory selection in lib/ratelimit.ts.
 */
export function getRepository(): AuthorityRepository {
  if (!cached) {
    cached = hasDatabase() ? new PostgresAuthorityRepository() : new JsonAuthorityRepository();
  }
  return cached;
}

/** Reset the cached backend (used by tests that toggle DATABASE_URL). */
export function resetRepository(): void {
  cached = null;
}
