import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { selectTools } from "@/lib/legal/tools/registry";
import { runTools } from "@/lib/legal/tools/router";
import type { Tool } from "@/lib/legal/tools/types";
import type { AgentStateType } from "@/lib/legal/state";

function baseState(overrides: Partial<AgentStateType> = {}): AgentStateType {
  return {
    sessionId: "router-test",
    messages: [],
    userMessage: "hi",
    hasLease: false,
    jurisdiction: "CA",
    currentIssue: "security_deposit",
    intent: "general",
    authority: null,
    guideContext: [],
    leaseContext: [],
    citations: [],
    answer: "",
    currentAsOf: null,
    path: [],
    toolTelemetry: [],
    ...overrides,
  } as AgentStateType;
}

/** A fake tool whose load() is a spy, so we can assert lazy loading precisely. */
function fakeTool(opts: {
  name: string;
  applies: boolean;
  pathLabel?: string;
  output?: unknown;
  outputSchema?: z.ZodType<unknown>;
  mergeKey?: keyof AgentStateType;
}): Tool<unknown, unknown> {
  const run = vi.fn(async () => opts.output ?? []);
  const load = vi.fn(async () => ({ run }));
  return {
    name: opts.name,
    description: opts.name,
    pathLabel: opts.pathLabel ?? opts.name,
    appliesTo: () => opts.applies,
    inputSchema: z.any(),
    outputSchema: opts.outputSchema ?? z.array(z.any()),
    selectInput: () => ({}),
    merge: (output) => (opts.mergeKey ? ({ [opts.mergeKey]: output } as Partial<AgentStateType>) : {}),
    load,
  };
}

describe("selectTools", () => {
  it("filters by appliesTo and preserves registry order", () => {
    const a = fakeTool({ name: "a", applies: true });
    const b = fakeTool({ name: "b", applies: false });
    const c = fakeTool({ name: "c", applies: true });
    expect(selectTools(baseState(), [a, b, c]).map((t) => t.name)).toEqual(["a", "c"]);
  });
});

describe("runTools", () => {
  it("loads ONLY selected tools", async () => {
    const selectedT = fakeTool({ name: "sel", applies: true, mergeKey: "guideContext" });
    const skippedT = fakeTool({ name: "skip", applies: false, mergeKey: "leaseContext" });

    await runTools(baseState(), [selectedT, skippedT]);

    expect(selectedT.load).toHaveBeenCalledTimes(1);
    expect(skippedT.load).not.toHaveBeenCalled();
  });

  it("merges disjoint slices and appends path labels in order", async () => {
    const guide = fakeTool({
      name: "guide",
      applies: true,
      pathLabel: "retrieveGuide",
      mergeKey: "guideContext",
      output: [{ text: "g" }],
    });
    const lease = fakeTool({
      name: "lease",
      applies: true,
      pathLabel: "analyzeLease",
      mergeKey: "leaseContext",
      output: [{ clauseText: "c" }],
    });

    const result = await runTools(baseState(), [guide, lease]);

    expect(result.guideContext).toEqual([{ text: "g" }]);
    expect(result.leaseContext).toEqual([{ clauseText: "c" }]);
    expect(result.path).toEqual(["retrieveGuide", "analyzeLease"]);
    expect(result.toolTelemetry?.map((t) => t.status)).toEqual(["ok", "ok"]);
  });

  it("skips a tool whose output fails its schema without merging or throwing", async () => {
    const bad = fakeTool({
      name: "bad",
      applies: true,
      mergeKey: "guideContext",
      output: { not: "an array" },
      outputSchema: z.array(z.object({ text: z.string() })),
    });

    const result = await runTools(baseState(), [bad]);

    expect(result.guideContext).toBeUndefined();
    expect(result.path).toBeUndefined();
    expect(result.toolTelemetry).toEqual([
      expect.objectContaining({ name: "bad", status: "skipped_output" }),
    ]);
  });

  it("records an error and continues when load throws", async () => {
    const boom: Tool<unknown, unknown> = {
      ...fakeTool({ name: "boom", applies: true }),
      load: vi.fn(async () => {
        throw new Error("import failed");
      }),
    };
    const ok = fakeTool({ name: "ok", applies: true, mergeKey: "guideContext", output: [] });

    const result = await runTools(baseState(), [boom, ok]);

    expect(result.toolTelemetry?.[0]).toMatchObject({ name: "boom", status: "error" });
    expect(result.toolTelemetry?.[1]).toMatchObject({ name: "ok", status: "ok" });
  });

  it("returns empty telemetry and no path when nothing is selected", async () => {
    const none = fakeTool({ name: "none", applies: false });
    const result = await runTools(baseState(), [none]);
    expect(result.toolTelemetry).toEqual([]);
    expect(result.path).toBeUndefined();
  });
});
