import type { AgencyContact, Issue, Jurisdiction, Overlay, Statute } from "@/lib/legal/data";

/**
 * Backend-agnostic authority access contract. Both the JSON (offline/CI) and
 * Postgres (real-data) repositories implement this so the rest of the agent
 * never changes when the data source changes. Everything returned here is
 * AUTHORITATIVE: it comes from the relational/JSON tables, never from vectors
 * or the LLM.
 */
export interface AuthorityResult {
  issue: Issue;
  /** The full statute rows governing the issue, in citation order. */
  statutes: Statute[];
  /** Deterministic numbers for the issue (e.g. {return_days:21}). */
  keyParameters: Record<string, number | string>;
  /** The jurisdiction the answer was resolved for (city or statewide). */
  jurisdiction: Jurisdiction;
  /** A city-specific overlay for this issue, if any. */
  overlay: Overlay | null;
  /** Where to report problems for this jurisdiction (or statewide fallback). */
  agencyContact: AgencyContact | null;
  /** Always-available legal-aid pointer (statewide). */
  legalAid: AgencyContact | null;
  /** The most conservative (oldest) "current as of" date across cited statutes. */
  lastVerified: string | null;
}

export interface AuthorityRepository {
  /**
   * Resolve an issue + jurisdiction into the authoritative statutes, key
   * parameters, optional city overlay, and contacts. Returns null only when the
   * issue id is unknown (callers treat that as out-of-scope).
   */
  lookup(issueId: string, jurisdictionId: string): Promise<AuthorityResult | null>;
}
