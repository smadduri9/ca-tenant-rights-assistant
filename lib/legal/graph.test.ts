import { describe, expect, it } from "vitest";
import { runChat } from "@/lib/legal/graph";

function sid(): string {
  return `t-${Math.random().toString(36).slice(2)}`;
}

describe("multi-turn agent (offline)", () => {
  it("answers a deposit question with the right issue, statute, and currency", async () => {
    const r = await runChat({ sessionId: sid(), message: "How long does my landlord have to return my deposit?" });
    expect(r.issue).toBe("security_deposit");
    expect(r.answer).toContain("21 calendar days");
    expect(r.currentAsOf).toBeTruthy();
    expect(r.citations.some((c) => c.section === "CIV-1950.5")).toBe(true);
    expect(r.path).toEqual(["classifyTurn", "lookupAuthority", "synthesize", "citationGate"]);
  });

  it("answers an entry question", async () => {
    const r = await runChat({ sessionId: sid(), message: "Can my landlord enter without notice?" });
    expect(r.issue).toBe("entry");
    expect(r.answer).toContain("24 hours");
    expect(r.citations.some((c) => c.section === "CIV-1954")).toBe(true);
  });

  it("routes emergencies to resources only", async () => {
    const r = await runChat({ sessionId: sid(), message: "My landlord changed the locks and locked me out!" });
    expect(r.path).toEqual(["classifyTurn", "emergencyResources"]);
    expect(r.answer).toContain("911");
  });

  it("refuses out-of-scope topics with legal-aid routing", async () => {
    const r = await runChat({ sessionId: sid(), message: "Can my landlord evict me for no reason?" });
    expect(r.path).toEqual(["classifyTurn", "scopeRefusal"]);
    expect(r.answer).toContain("LawHelpCA");
  });

  it("remembers issue and jurisdiction across turns", async () => {
    const session = sid();
    const first = await runChat({ sessionId: session, message: "My security deposit question is about my place in Oakland." });
    expect(first.issue).toBe("security_deposit");
    expect(first.jurisdiction).toBe("oakland");

    const follow = await runChat({ sessionId: session, message: "How long do they have to give it back?" });
    expect(follow.issue).toBe("security_deposit");
    expect(follow.jurisdiction).toBe("oakland");
    expect(follow.answer).toContain("21 calendar days");
  });
});
