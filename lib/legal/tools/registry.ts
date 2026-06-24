import type { AgentStateType } from "@/lib/legal/state";
import type { Tool } from "@/lib/legal/tools/types";
import { guideRetrievalTool } from "@/lib/legal/tools/guide-retrieval";
import { leaseAnalysisTool } from "@/lib/legal/tools/lease-analysis";

/**
 * The optional-capability registry. Array order is the deterministic selection
 * and execution order (guide grounding before lease analysis, matching the
 * pre-registry graph). Adding a capability is a one-line registry edit -- no new
 * graph nodes or conditional edges.
 */
export const TOOL_REGISTRY: Tool<unknown, unknown>[] = [
  guideRetrievalTool as Tool<unknown, unknown>,
  leaseAnalysisTool as Tool<unknown, unknown>,
];

/** Deterministically pick the tools that apply to this turn. Pure, no loading. */
export function selectTools(
  state: AgentStateType,
  registry: Tool<unknown, unknown>[] = TOOL_REGISTRY,
): Tool<unknown, unknown>[] {
  return registry.filter((tool) => tool.appliesTo(state));
}
