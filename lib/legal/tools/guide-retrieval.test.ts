import { afterEach, describe, expect, it } from "vitest";
import { guideRetrievalTool } from "@/lib/legal/tools/guide-retrieval";
import { JsonAuthorityRepository } from "@/lib/legal/repository/json-repository";
import type { AgentStateType } from "@/lib/legal/state";

const repo = new JsonAuthorityRepository();

async function stateForDeposit(): Promise<AgentStateType> {
  const authority = (await repo.lookup("security_deposit", "CA"))!;
  return {
    sessionId: "guide-test",
    messages: [],
    userMessage: "how long to get my deposit back",
    hasLease: false,
    jurisdiction: "CA",
    currentIssue: "security_deposit",
    intent: "general",
    authority,
    guideContext: [],
    leaseContext: [],
    citations: [],
    answer: "",
    currentAsOf: authority.lastVerified,
    path: [],
    toolTelemetry: [],
  } as AgentStateType;
}

describe("guide_retrieval descriptor", () => {
  afterEach(() => {
    delete process.env.ENABLE_RAG;
  });

  it("applies only when RAG is enabled", async () => {
    const state = await stateForDeposit();
    delete process.env.ENABLE_RAG;
    expect(guideRetrievalTool.appliesTo(state)).toBe(false);
    process.env.ENABLE_RAG = "true";
    expect(guideRetrievalTool.appliesTo(state)).toBe(true);
  });

  it("derives a non-empty query and the issue topic from state", async () => {
    const state = await stateForDeposit();
    const input = guideRetrievalTool.selectInput(state);
    expect(input.query.length).toBeGreaterThan(0);
    expect(input.topic).toBe(state.authority!.issue.topic);
    expect(input.limit).toBeGreaterThan(0);
    expect(guideRetrievalTool.inputSchema.safeParse(input).success).toBe(true);
  });

  it("merges retrieved passages into guideContext only", () => {
    const merged = guideRetrievalTool.merge([
      { text: "passage", sourceUrl: "https://x", guideName: "Guide", score: 0.9 },
    ]);
    expect(merged).toEqual({
      guideContext: [{ text: "passage", sourceUrl: "https://x", guideName: "Guide", score: 0.9 }],
    });
  });
});
