import type { AgentStateType, GuideCitation } from "@/lib/legal/state";

/**
 * RAG over official self-help guides (CA Courts, HCD). Strictly additive: it
 * retrieves plain-language grounding passages and citations for synthesize, but
 * NEVER decides what the law says (that is the deterministic authority lookup).
 * Disabled unless ENABLE_RAG === "true". Heavy deps load via dynamic import so
 * they never enter the request path when RAG is off / the tool isn't selected.
 */
export function isRagEnabled(): boolean {
  return process.env.ENABLE_RAG === "true";
}

const SCORE_THRESHOLD = 0.3;
const MAX_PASSAGE_CHARS = 600;
const MAX_PASSAGES = 3;
const SEARCH_CANDIDATES = 6;

export interface GuideRetrievalInput {
  query: string;
  topic?: string;
  /** Candidate neighbors to fetch before score-filtering down to MAX_PASSAGES. */
  limit: number;
}

/** Build the retrieval query from the issue + the user's own words (local embed). */
export function buildQuery(state: AgentStateType): string {
  const parts: string[] = [];
  if (state.authority) {
    parts.push(state.authority.issue.label);
    parts.push(state.authority.statutes.map((s) => s.title).join(" "));
  }
  parts.push(state.userMessage);
  return parts.filter(Boolean).join(" ").slice(0, 500);
}

/** Default candidate count for a guide search (exported so selectInput stays in sync). */
export function searchCandidates(): number {
  return SEARCH_CANDIDATES;
}

/**
 * Heavy implementation behind the guide_retrieval tool. The Qdrant client and
 * local embedding model load via dynamic import so they only enter the request
 * path once the tool is selected. Best-effort: any failure (or a missing Qdrant
 * backend) returns [] so a RAG hiccup never breaks the grounded answer.
 */
export async function retrieveGuides(input: GuideRetrievalInput): Promise<GuideCitation[]> {
  try {
    const { hasQdrant, searchGuides } = await import("@/lib/qdrant");
    if (!hasQdrant()) return [];

    const { embed } = await import("@/lib/embeddings");
    const vector = await embed(input.query);
    const hits = await searchGuides(vector, input.limit, input.topic);

    return hits
      .filter((hit) => hit.text && hit.score >= SCORE_THRESHOLD)
      .slice(0, MAX_PASSAGES)
      .map((hit) => ({
        text: hit.text.slice(0, MAX_PASSAGE_CHARS),
        sourceUrl: hit.sourceUrl,
        guideName: hit.guideName,
        score: hit.score,
      }));
  } catch {
    // Retrieval is best-effort; never break the answer on a RAG failure.
    return [];
  }
}
