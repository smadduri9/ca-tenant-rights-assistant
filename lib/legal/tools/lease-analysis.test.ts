import { afterEach, describe, expect, it } from "vitest";
import { leaseAnalysisTool } from "@/lib/legal/tools/lease-analysis";
import { clearAllLeases, storeLease } from "@/lib/legal/lease-store";
import { JsonAuthorityRepository } from "@/lib/legal/repository/json-repository";
import type { AgentStateType } from "@/lib/legal/state";

const repo = new JsonAuthorityRepository();

async function stateForLease(overrides: Partial<AgentStateType>): Promise<AgentStateType> {
  const authority = (await repo.lookup("security_deposit", "CA"))!;
  return {
    sessionId: "lease-test",
    messages: [],
    userMessage: "what does my lease say about my deposit",
    hasLease: true,
    jurisdiction: "CA",
    currentIssue: "security_deposit",
    intent: "about_lease",
    authority,
    guideContext: [],
    leaseContext: [],
    citations: [],
    answer: "",
    currentAsOf: authority.lastVerified,
    path: [],
    toolTelemetry: [],
    ...overrides,
  } as AgentStateType;
}

describe("lease_analysis descriptor", () => {
  afterEach(() => clearAllLeases());

  it("applies only when intent is about_lease and a lease is held", async () => {
    const state = await stateForLease({ sessionId: "lease-applies" });
    expect(leaseAnalysisTool.appliesTo(state)).toBe(false); // no lease stored yet

    storeLease("lease-applies", [{ text: "Deposit is nonrefundable.", vector: [0.1, 0.2, 0.3] }]);
    expect(leaseAnalysisTool.appliesTo(state)).toBe(true);

    const general = await stateForLease({ sessionId: "lease-applies", intent: "general" });
    expect(leaseAnalysisTool.appliesTo(general)).toBe(false);
  });

  it("derives a query plus the governing statute section from state", async () => {
    const state = await stateForLease({ sessionId: "lease-input" });
    const input = leaseAnalysisTool.selectInput(state);
    expect(input.sessionId).toBe("lease-input");
    expect(input.query.length).toBeGreaterThan(0);
    expect(input.issueId).toBe("security_deposit");
    expect(input.statuteSection).toBe("CIV-1950.5");
    expect(leaseAnalysisTool.inputSchema.safeParse(input).success).toBe(true);
  });
});
