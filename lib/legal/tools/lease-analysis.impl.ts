import { embed } from "@/lib/embeddings";
import { matchClauses } from "@/lib/legal/lease-store";
import type { LeaseMatch } from "@/lib/legal/state";

/**
 * Heavy implementation behind the lease_analysis tool. Statically imports the
 * embedding model + in-memory lease store; this module is only ever pulled in
 * via the tool's load(), so a turn that isn't about the lease never imports it.
 */
export interface LeaseAnalysisInput {
  sessionId: string;
  query: string;
  issueId: string;
  statuteSection: string;
}

const MAX_CLAUSES = 2;

/**
 * Find the lease clauses most similar to the current issue's governing statute
 * and surface their exact text + the statute they map to. Never renders a
 * verdict; synthesize compares clause vs statute. Best-effort: returns [] on any
 * failure so a lease hiccup never breaks the grounded answer.
 */
export async function analyzeLeaseClauses(input: LeaseAnalysisInput): Promise<LeaseMatch[]> {
  try {
    const queryVector = await embed(input.query);
    const matches = matchClauses(input.sessionId, queryVector, MAX_CLAUSES);
    return matches.map((m) => ({
      clauseText: m.text,
      issueId: input.issueId,
      statuteSection: input.statuteSection,
      similarity: m.similarity,
    }));
  } catch {
    return [];
  }
}
