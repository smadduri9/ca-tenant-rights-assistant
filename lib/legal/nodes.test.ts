import { describe, expect, it } from "vitest";
import { JsonAuthorityRepository } from "@/lib/legal/repository/json-repository";
import { answerIsGrounded, buildAnswer, citationGate } from "@/lib/legal/nodes";
import type { AgentStateType } from "@/lib/legal/state";
import type { AuthorityResult } from "@/lib/legal/repository/types";

const repo = new JsonAuthorityRepository();

function makeState(overrides: Partial<AgentStateType> & { authority: AuthorityResult }): AgentStateType {
  const { authority, ...rest } = overrides;
  return {
    sessionId: "test",
    messages: [],
    userMessage: "",
    hasLease: false,
    jurisdiction: authority.jurisdiction.id,
    currentIssue: authority.issue.id,
    intent: "general",
    authority,
    guideContext: [],
    leaseContext: [],
    citations: [],
    answer: "",
    currentAsOf: authority.lastVerified,
    path: [],
    ...rest,
  } as AgentStateType;
}

describe("answer assembly + citation gate", () => {
  it("builds a grounded security-deposit answer with a verbatim quote and currency", async () => {
    const authority = (await repo.lookup("security_deposit", "CA"))!;
    const state = makeState({ authority, userMessage: "how long to return my deposit" });
    const { answer, citations } = buildAnswer(state);

    expect(answer).toContain("21 calendar days");
    expect(answer).toContain("No later than 21 calendar days"); // verbatim statute quote
    expect(answer).toContain("legal information, not legal advice");
    expect(answer).toContain("Current as of");
    expect(citations.some((c) => c.section === "CIV-1950.5")).toBe(true);
  });

  it("quotes the 24-hour entry rule for entry questions", async () => {
    const authority = (await repo.lookup("entry", "CA"))!;
    const state = makeState({ authority, userMessage: "can my landlord enter without notice" });
    const { answer } = buildAnswer(state);
    expect(answer).toContain("Twenty-four hours shall be presumed");
    expect(answer).toContain("24 hours");
  });

  it("includes a city overlay when present", async () => {
    const authority = (await repo.lookup("security_deposit", "san-francisco"))!;
    const state = makeState({ authority, userMessage: "deposit interest in san francisco" });
    const { answer, citations } = buildAnswer(state);
    expect(answer).toContain("Local rule for San Francisco");
    expect(citations.some((c) => c.kind === "overlay")).toBe(true);
  });

  it("shows lease clauses without rendering a verdict", async () => {
    const authority = (await repo.lookup("security_deposit", "CA"))!;
    const state = makeState({
      authority,
      userMessage: "my lease deposit clause",
      leaseContext: [{ clauseText: "Deposit is nonrefundable.", issueId: "security_deposit", statuteSection: "CIV-1950.5", similarity: 0.8 }],
    });
    const { answer } = buildAnswer(state);
    expect(answer).toContain("From your lease, this clause appears related");
    expect(answer).toContain("not a determination that the clause is illegal");
  });

  it("answerIsGrounded rejects a missing disclaimer or contradicted key number", async () => {
    const authority = (await repo.lookup("entry", "CA"))!;
    const state = makeState({ authority, userMessage: "entry notice" });
    expect(answerIsGrounded(buildAnswer(state).answer, makeState({ authority, userMessage: "entry notice", citations: buildAnswer(state).citations }))).toBe(true);

    const grounded = makeState({ authority, userMessage: "entry notice", citations: buildAnswer(state).citations });
    expect(answerIsGrounded("Landlords need 48 hours. This is legal information, not legal advice. 1954", grounded)).toBe(false);
    expect(answerIsGrounded("No disclaimer but mentions 1954 and 24 hours", grounded)).toBe(false);
  });

  it("citationGate replaces an ungrounded candidate with the deterministic answer", async () => {
    const authority = (await repo.lookup("security_deposit", "CA"))!;
    const state = makeState({
      authority,
      userMessage: "deposit return",
      answer: "Your landlord can keep whatever they want.", // ungrounded, no disclaimer/citation
      citations: buildAnswer(makeState({ authority })).citations,
    });
    const result = await citationGate(state);
    expect(result.answer).toContain("21 calendar days");
    expect(result.answer).toContain("legal information, not legal advice");
    expect(result.messages?.[0]?.role).toBe("assistant");
  });
});
