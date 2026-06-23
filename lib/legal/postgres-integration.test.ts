import { afterAll, describe, expect, it } from "vitest";
import { PostgresAuthorityRepository } from "@/lib/legal/repository/postgres-repository";
import { closeDb } from "@/lib/db/client";

/**
 * Integration test for the real-data Postgres backend. Skipped unless
 * DATABASE_URL is set, so the core suite stays serviceless. The CI integration
 * job provisions Postgres, runs migrations + the domain seed, then runs this
 * file. It asserts the seeded data reproduces the offline authority behavior.
 */
const suite = process.env.DATABASE_URL ? describe : describe.skip;

suite("postgres authority backend (integration)", () => {
  afterAll(async () => {
    await closeDb();
  });

  it("resolves the seeded security-deposit authority exactly", async () => {
    const repo = new PostgresAuthorityRepository();
    const result = await repo.lookup("security_deposit", "CA");
    expect(result).not.toBeNull();
    expect(result!.keyParameters.return_days).toBe(21);
    expect(result!.statutes.map((s) => s.section)).toContain("CIV-1950.5");
    expect(result!.statutes.find((s) => s.section === "CIV-1950.5")!.fullText).toContain("21 calendar days");
  });

  it("resolves the San Francisco deposit-interest overlay", async () => {
    const repo = new PostgresAuthorityRepository();
    const result = await repo.lookup("security_deposit", "san-francisco");
    expect(result!.overlay?.ruleType).toBe("deposit_interest");
  });

  it("resolves the 24-hour entry rule", async () => {
    const repo = new PostgresAuthorityRepository();
    const result = await repo.lookup("entry", "CA");
    expect(result!.keyParameters.entry_notice_hours).toBe(24);
  });

  it("returns null for an unknown issue", async () => {
    const repo = new PostgresAuthorityRepository();
    expect(await repo.lookup("eviction", "CA")).toBeNull();
  });
});
