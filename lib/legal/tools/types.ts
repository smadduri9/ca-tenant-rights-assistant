import type { z } from "zod";
import type { AgentStateType } from "@/lib/legal/state";

/**
 * Typed descriptor for an OPTIONAL capability tool. The descriptor is
 * intentionally lightweight (zod + types only): it never imports a tool's heavy
 * implementation at module load. Only load() pulls the deps, and only when the
 * tool has been deterministically selected for the turn.
 *
 * Tool selection is a pure function of agent state (appliesTo) -- never an
 * LLM/free-form pick -- so the routed behavior stays reproducible, which is the
 * whole point of this safety-first assistant. The mandatory deterministic steps
 * (safety gate, authority lookup) are graph nodes, NOT tools.
 */
export interface Tool<Input, Output> {
  /** Stable machine name used in selection logs (e.g. "guide_retrieval"). */
  name: string;
  /** Human-readable description of what the tool contributes. */
  description: string;
  /**
   * The path label appended to AgentState.path when the tool runs. Reuses the
   * legacy node names ("retrieveGuide"/"analyzeLease") so the executed path is
   * unchanged from the pre-registry graph.
   */
  pathLabel: string;
  /** Deterministic predicate: does this tool apply given the current state? */
  appliesTo(state: AgentStateType): boolean;
  /** Validates the input derived from state before the impl runs. */
  inputSchema: z.ZodType<Input>;
  /** Validates the impl's output before it is merged into state. */
  outputSchema: z.ZodType<Output>;
  /** Pure derivation of the tool's input from agent state. */
  selectInput(state: AgentStateType): Input;
  /** Maps validated output onto a disjoint slice of AgentState. */
  merge(output: Output): Partial<AgentStateType>;
  /** Lazily import the heavy implementation. Called only when selected. */
  load(): Promise<{ run(input: Input): Promise<Output> }>;
}

/** Per-tool, PII-free telemetry for one turn (names + latencies only). */
export interface ToolTelemetry {
  name: string;
  loadMs: number;
  execMs: number;
  status: "ok" | "skipped_input" | "skipped_output" | "error";
}

/** Identity helper that preserves I/O inference at the tool definition site. */
export function defineTool<Input, Output>(tool: Tool<Input, Output>): Tool<Input, Output> {
  return tool;
}
