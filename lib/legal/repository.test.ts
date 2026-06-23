import { describe, expect, it } from "vitest";
import { JsonAuthorityRepository } from "@/lib/legal/repository/json-repository";

const repo = new JsonAuthorityRepository();

describe("authority repository (JSON backend)", () => {
  it("returns the deterministic security-deposit key parameters", async () => {
    const result = await repo.lookup("security_deposit", "CA");
    expect(result).not.toBeNull();
    expect(result!.keyParameters.return_days).toBe(21);
    expect(result!.keyParameters.deposit_cap_months).toBe(1);
    expect(result!.statutes.map((s) => s.section)).toContain("CIV-1950.5");
    expect(result!.lastVerified).toBeTruthy();
  });

  it("returns the 24-hour entry-notice parameter and CIV-1954", async () => {
    const result = await repo.lookup("entry", "CA");
    expect(result!.keyParameters.entry_notice_hours).toBe(24);
    expect(result!.statutes.map((s) => s.section)).toEqual(["CIV-1954"]);
  });

  it("includes the full habitability statute chain", async () => {
    const result = await repo.lookup("habitability", "CA");
    const sections = result!.statutes.map((s) => s.section);
    expect(sections).toContain("CIV-1941.1");
    expect(sections).toContain("CIV-1942");
    expect(sections).toContain("CIV-1942.5");
  });

  it("surfaces a San Francisco deposit-interest overlay", async () => {
    const result = await repo.lookup("security_deposit", "san-francisco");
    expect(result!.overlay).not.toBeNull();
    expect(result!.overlay!.ruleType).toBe("deposit_interest");
    expect(result!.jurisdiction.id).toBe("san-francisco");
  });

  it("resolves a city agency contact, with a statewide legal-aid fallback", async () => {
    const result = await repo.lookup("habitability", "oakland");
    expect(result!.agencyContact?.jurisdictionId).toBe("oakland");
    expect(result!.legalAid?.url).toContain("lawhelpca");
  });

  it("falls back to statewide rules when a city has no overlay", async () => {
    const result = await repo.lookup("security_deposit", "oakland");
    expect(result!.overlay).toBeNull();
    expect(result!.statutes.map((s) => s.section)).toContain("CIV-1950.5");
  });

  it("returns null for an unknown issue", async () => {
    expect(await repo.lookup("eviction", "CA")).toBeNull();
  });
});
