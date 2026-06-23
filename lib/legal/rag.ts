import type { AgentStateType, GuideCitation } from "@/lib/legal/state";

/**
 * RAG over official self-help guides (CA Courts, HCD). Strictly additive: it
 * retrieves plain-language grounding passages and citations for synthesize, but
 * NEVER decides what the law says (that is the deterministic authority lookup).
 * Disabled unless ENABLE_RAG === "true". Heavy deps load via dynamic import so
 * they never enter the request path when RAG is off.
 */
export function isRagEnabled(): boolean {
  return process.env.ENABLE_RAG === "true";
}

const SCORE_THRESHOLD = 0.3;
const MAX_PASSAGE_CHARS = 600;
const MAX_PASSAGES = 3;

/** Build the retrieval query from the issue + the user's own words (local embed). */
function buildQuery(state: AgentStateType): string {
  const parts: string[] = [];
  if (state.authority) {
    parts.push(state.authority.issue.label);
    parts.push(state.authority.statutes.map((s) => s.title).join(" "));
  }
  parts.push(state.userMessage);
  return parts.filter(Boolean).join(" ").slice(0, 500);
}

/**
 * LangGraph node: retrieve guide passages. Returns an empty partial (no path
 * append, no state change) when RAG is disabled or unavailable, so the executed
 * `path` is identical to the deterministic flow in the default configuration.
 */
export async function retrieveGuideNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  if (!isRagEnabled()) return {};

  try {
    const { hasQdrant, searchGuides } = await import("@/lib/qdrant");
    if (!hasQdrant()) return {};

    const { embed } = await import("@/lib/embeddings");
    const topic = state.authority?.issue.topic;
    const vector = await embed(buildQuery(state));
    const hits = await searchGuides(vector, 6, topic);

    const guideContext: GuideCitation[] = hits
      .filter((hit) => hit.text && hit.score >= SCORE_THRESHOLD)
      .slice(0, MAX_PASSAGES)
      .map((hit) => ({
        text: hit.text.slice(0, MAX_PASSAGE_CHARS),
        sourceUrl: hit.sourceUrl,
        guideName: hit.guideName,
        score: hit.score,
      }));

    return { guideContext, path: ["retrieveGuide"] };
  } catch {
    // Retrieval is best-effort; never break the answer on a RAG failure.
    return {};
  }
}
