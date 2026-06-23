import { describe, expect, it } from "vitest";
import { chunkIntoClauses } from "@/lib/legal/lease-chunk";

describe("lease clause chunking", () => {
  it("splits on numbered sections and blank lines", () => {
    const text = [
      "1. The monthly rent is due on the first of each month and is considered late after the fifth.",
      "2. The security deposit shall be returned within the time required by California law after move-out.",
      "3. The landlord may enter the unit only after giving proper written notice as required by law.",
    ].join("\n\n");
    const clauses = chunkIntoClauses(text);
    expect(clauses.length).toBeGreaterThanOrEqual(3);
    expect(clauses.some((c) => c.includes("security deposit"))).toBe(true);
  });

  it("returns nothing for empty input", () => {
    expect(chunkIntoClauses("   ")).toEqual([]);
  });

  it("packs an oversized block into bounded chunks", () => {
    const long = "This is a sentence. ".repeat(200);
    const clauses = chunkIntoClauses(long);
    expect(clauses.length).toBeGreaterThan(1);
    for (const c of clauses) expect(c.length).toBeLessThanOrEqual(701);
  });
});
