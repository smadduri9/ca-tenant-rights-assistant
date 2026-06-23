import { StateGraph, START, END, MemorySaver } from "@langchain/langgraph";
import { AgentState, type AgentStateType, type Citation, type LeaseMatch } from "@/lib/legal/state";
import {
  analyzeLease,
  citationGate,
  classifyTurn,
  emergencyResources,
  lookupAuthority,
  routeAfterGuide,
  safetyRoute,
  scopeRefusal,
  synthesize,
} from "@/lib/legal/nodes";
import { retrieveGuideNode } from "@/lib/legal/rag";

/**
 * Multi-turn tenant-rights agent.
 *
 *   classifyTurn -> safetyGate(decision) -> emergency | out_of_scope | in_scope
 *   in_scope: lookupAuthority -> retrieveGuide -> [analyzeLease] -> synthesize -> citationGate
 *
 * Compiled with a MemorySaver checkpointer keyed by sessionId so jurisdiction
 * and issue context persist across turns.
 */
const workflow = new StateGraph(AgentState)
  .addNode("classifyTurn", classifyTurn)
  .addNode("emergencyResources", emergencyResources)
  .addNode("scopeRefusal", scopeRefusal)
  .addNode("lookupAuthority", lookupAuthority)
  .addNode("retrieveGuide", retrieveGuideNode)
  .addNode("analyzeLease", analyzeLease)
  .addNode("synthesize", synthesize)
  .addNode("citationGate", citationGate)
  .addEdge(START, "classifyTurn")
  .addConditionalEdges("classifyTurn", safetyRoute, {
    emergencyResources: "emergencyResources",
    scopeRefusal: "scopeRefusal",
    lookupAuthority: "lookupAuthority",
  })
  .addEdge("emergencyResources", END)
  .addEdge("scopeRefusal", END)
  .addEdge("lookupAuthority", "retrieveGuide")
  .addConditionalEdges("retrieveGuide", routeAfterGuide, {
    analyzeLease: "analyzeLease",
    synthesize: "synthesize",
  })
  .addEdge("analyzeLease", "synthesize")
  .addEdge("synthesize", "citationGate")
  .addEdge("citationGate", END);

const checkpointer = new MemorySaver();
export const tenantAgent = workflow.compile({ checkpointer });

export interface ChatResult {
  answer: string;
  citations: Citation[];
  currentAsOf: string | null;
  issue: string | null;
  jurisdiction: string;
  leaseClauses: LeaseMatch[];
  path: string[];
}

/**
 * Run one chat turn. State is persisted per sessionId via the checkpointer, so
 * follow-up turns remember the jurisdiction and issue. `path` excludes the
 * accumulated history from prior turns by reporting only this turn's nodes.
 */
export async function runChat(input: {
  sessionId: string;
  message: string;
  hasLease?: boolean;
}): Promise<ChatResult> {
  const config = { configurable: { thread_id: input.sessionId } };

  // Snapshot how many nodes have already executed so we can report only this
  // turn's routed path (the checkpointer accumulates path across turns).
  let priorPathLength = 0;
  try {
    const snapshot = await tenantAgent.getState(config);
    priorPathLength = (snapshot.values?.path as string[] | undefined)?.length ?? 0;
  } catch {
    priorPathLength = 0;
  }

  const final = await tenantAgent.invoke(
    {
      sessionId: input.sessionId,
      userMessage: input.message.trim(),
      hasLease: Boolean(input.hasLease),
      messages: [{ role: "user", content: input.message.trim() }],
    },
    config,
  );

  return {
    answer: final.answer,
    citations: final.citations ?? [],
    currentAsOf: final.currentAsOf ?? null,
    issue: final.currentIssue ?? null,
    jurisdiction: final.jurisdiction,
    leaseClauses: final.leaseContext ?? [],
    path: (final.path ?? []).slice(priorPathLength),
  };
}
