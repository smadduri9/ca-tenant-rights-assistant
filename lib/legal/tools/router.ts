import type { AgentStateType } from "@/lib/legal/state";
import type { Tool, ToolTelemetry } from "@/lib/legal/tools/types";
import { TOOL_REGISTRY, selectTools } from "@/lib/legal/tools/registry";

/**
 * Run the tools that apply to this turn, in registry order. For each selected
 * tool: lazy-load the impl, validate the state-derived input, run it, validate
 * the output, then merge it into a disjoint state slice. Best-effort throughout
 * (mirrors rag.ts): any load/run/validation failure is recorded in telemetry
 * and skipped, never thrown, so an optional tool can never break the turn.
 *
 * Selection and ordering are pure functions of state, so the merged result and
 * the executed path stay deterministic.
 */
export async function runTools(
  state: AgentStateType,
  registry: Tool<unknown, unknown>[] = TOOL_REGISTRY,
): Promise<Partial<AgentStateType>> {
  const selected = selectTools(state, registry);
  const updates: Partial<AgentStateType> = {};
  const path: string[] = [];
  const toolTelemetry: ToolTelemetry[] = [];

  for (const tool of selected) {
    const record: ToolTelemetry = { name: tool.name, loadMs: 0, execMs: 0, status: "ok" };

    const loadStart = Date.now();
    let run: (input: unknown) => Promise<unknown>;
    try {
      run = (await tool.load()).run;
    } catch {
      record.status = "error";
      record.loadMs = Date.now() - loadStart;
      toolTelemetry.push(record);
      continue;
    }
    record.loadMs = Date.now() - loadStart;

    const parsedInput = tool.inputSchema.safeParse(tool.selectInput(state));
    if (!parsedInput.success) {
      record.status = "skipped_input";
      toolTelemetry.push(record);
      continue;
    }

    const execStart = Date.now();
    let output: unknown;
    try {
      output = await run(parsedInput.data);
    } catch {
      record.status = "error";
      record.execMs = Date.now() - execStart;
      toolTelemetry.push(record);
      continue;
    }
    record.execMs = Date.now() - execStart;

    const parsedOutput = tool.outputSchema.safeParse(output);
    if (!parsedOutput.success) {
      record.status = "skipped_output";
      toolTelemetry.push(record);
      continue;
    }

    Object.assign(updates, tool.merge(parsedOutput.data));
    path.push(tool.pathLabel);
    toolTelemetry.push(record);
  }

  // Append path only for tools that ran, so the default (no-tool) turn keeps its
  // byte-for-byte path. Always set toolTelemetry (even empty) for clean per-turn logs.
  return { ...updates, ...(path.length ? { path } : {}), toolTelemetry };
}

/** Graph node wrapping the default registry. */
export async function toolRouter(state: AgentStateType): Promise<Partial<AgentStateType>> {
  return runTools(state);
}
