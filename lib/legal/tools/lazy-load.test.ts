import { afterEach, describe, expect, it, vi } from "vitest";
import { runChat } from "@/lib/legal/graph";
import { guideRetrievalTool } from "@/lib/legal/tools/guide-retrieval";
import { leaseAnalysisTool } from "@/lib/legal/tools/lease-analysis";

function sid(): string {
  return `lazy-${Math.random().toString(36).slice(2)}`;
}

/**
 * Proves the core guarantee: a tool's heavy implementation is loaded ONLY when
 * the tool is deterministically selected. We spy on load() (the lazy boundary);
 * if it is never called, the impl module and its deps never enter the request
 * path for that turn.
 */
describe("tool lazy-loading", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.ENABLE_RAG;
  });

  it("loads NO tools on the default deposit turn (RAG off, no lease)", async () => {
    const guideLoad = vi.spyOn(guideRetrievalTool, "load");
    const leaseLoad = vi.spyOn(leaseAnalysisTool, "load");

    const r = await runChat({ sessionId: sid(), message: "How long to return my security deposit?" });

    expect(guideLoad).not.toHaveBeenCalled();
    expect(leaseLoad).not.toHaveBeenCalled();
    expect(r.tools).toEqual([]);
    expect(r.path).toEqual(["classifyTurn", "lookupAuthority", "synthesize", "citationGate"]);
  });

  it("loads only the guide tool when RAG is enabled", async () => {
    process.env.ENABLE_RAG = "true";
    const guideLoad = vi.spyOn(guideRetrievalTool, "load");
    const leaseLoad = vi.spyOn(leaseAnalysisTool, "load");

    const r = await runChat({ sessionId: sid(), message: "How long to return my security deposit?" });

    expect(guideLoad).toHaveBeenCalledTimes(1);
    expect(leaseLoad).not.toHaveBeenCalled();
    expect(r.tools.map((t) => t.name)).toEqual(["guide_retrieval"]);
  });
});
