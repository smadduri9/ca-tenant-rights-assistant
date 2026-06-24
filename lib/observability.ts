/**
 * Structured, per-turn observability. Logs only non-sensitive routing metadata
 * \u2014 never raw user messages, lease text, or PII. Safe to ship to a log
 * aggregator.
 */
/** Per-tool routing metadata for a turn. Names + latencies only -- no PII. */
export interface ToolLog {
  name: string;
  loadMs: number;
  execMs: number;
  status: string;
}

export interface TurnLog {
  sessionId: string;
  issue: string | null;
  jurisdiction: string;
  intent?: string;
  retrievedStatutes: string[];
  citationCount: number;
  ragScore: number | null;
  leaseClauseCount: number;
  /** The tools the router selected and ran this turn (empty for most turns). */
  tools?: ToolLog[];
  path: string[];
  latencyMs: number;
}

/**
 * Hash the sessionId so logs can correlate a session without storing the raw id
 * a client controls. (Lightweight, non-cryptographic; good enough for grouping.)
 */
function hashSession(sessionId: string): string {
  let h = 0;
  for (let i = 0; i < sessionId.length; i += 1) {
    h = (Math.imul(31, h) + sessionId.charCodeAt(i)) | 0;
  }
  return `s_${(h >>> 0).toString(36)}`;
}

export function logTurn(log: TurnLog): void {
  const record = {
    type: "tenant_turn",
    ts: new Date().toISOString(),
    session: hashSession(log.sessionId),
    issue: log.issue,
    jurisdiction: log.jurisdiction,
    intent: log.intent ?? null,
    retrievedStatutes: log.retrievedStatutes,
    citationCount: log.citationCount,
    ragScore: log.ragScore,
    leaseClauseCount: log.leaseClauseCount,
    tools: log.tools ?? [],
    path: log.path,
    latencyMs: log.latencyMs,
  };
  console.log(JSON.stringify(record));
}
