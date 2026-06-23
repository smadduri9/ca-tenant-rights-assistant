import { afterEach, describe, expect, it } from "vitest";
import { clearAllLeases, deleteLease, hasLease, matchClauses, storeLease } from "@/lib/legal/lease-store";

afterEach(() => {
  clearAllLeases();
  delete process.env.LEASE_SESSION_TTL_MS;
});

describe("ephemeral lease store", () => {
  it("stores and matches clauses by cosine similarity", () => {
    storeLease("s1", [
      { text: "Deposit is nonrefundable.", vector: [1, 0, 0] },
      { text: "Tenant pays for landscaping.", vector: [0, 1, 0] },
    ]);
    expect(hasLease("s1")).toBe(true);
    const matches = matchClauses("s1", [1, 0, 0], 1);
    expect(matches).toHaveLength(1);
    expect(matches[0].text).toContain("nonrefundable");
  });

  it("expires sessions after the TTL", async () => {
    process.env.LEASE_SESSION_TTL_MS = "1";
    storeLease("s2", [{ text: "clause", vector: [1, 0] }]);
    await new Promise((r) => setTimeout(r, 10));
    expect(hasLease("s2")).toBe(false);
    expect(matchClauses("s2", [1, 0])).toHaveLength(0);
  });

  it("lets a user purge their lease immediately", () => {
    storeLease("s3", [{ text: "clause", vector: [1, 0] }]);
    deleteLease("s3");
    expect(hasLease("s3")).toBe(false);
  });
});
