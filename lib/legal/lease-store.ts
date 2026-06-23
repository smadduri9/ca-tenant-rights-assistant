import { cosineSimilarity } from "@/lib/embeddings";

/**
 * Ephemeral, in-memory store for uploaded lease clauses. Lease text is held
 * ONLY in process memory, already PII-redacted, with a hard TTL, and is NEVER
 * written to disk, the database, or Qdrant. Entries are evicted lazily on
 * access and proactively by a periodic sweep.
 */
export interface LeaseClause {
  text: string;
  vector: number[];
}

interface LeaseSession {
  clauses: LeaseClause[];
  expiresAt: number;
}

const sessions = new Map<string, LeaseSession>();

const DEFAULT_TTL_MS = 30 * 60 * 1000;

export function leaseTtlMs(): number {
  const parsed = Number(process.env.LEASE_SESSION_TTL_MS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_TTL_MS;
}

function sweep(): void {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id);
  }
}

export function storeLease(sessionId: string, clauses: LeaseClause[]): void {
  sweep();
  sessions.set(sessionId, { clauses, expiresAt: Date.now() + leaseTtlMs() });
}

export function hasLease(sessionId: string): boolean {
  const session = sessions.get(sessionId);
  if (!session) return false;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return false;
  }
  return true;
}

export function deleteLease(sessionId: string): void {
  sessions.delete(sessionId);
}

export function clearAllLeases(): void {
  sessions.clear();
}

/** Top-k lease clauses most similar to a query vector (in-memory cosine). */
export function matchClauses(
  sessionId: string,
  queryVector: number[],
  k = 2,
  minSimilarity = 0.25,
): { text: string; similarity: number }[] {
  const session = sessions.get(sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) sessions.delete(sessionId);
    return [];
  }
  return session.clauses
    .map((c) => ({ text: c.text, similarity: cosineSimilarity(queryVector, c.vector) }))
    .filter((c) => c.similarity >= minSimilarity)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k);
}
