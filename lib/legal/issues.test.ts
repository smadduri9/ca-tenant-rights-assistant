import { describe, expect, it } from "vitest";
import {
  classifyDeterministic,
  classifyIssue,
  detectJurisdiction,
  isEmergency,
  isOutOfScope,
  mentionsLease,
} from "@/lib/legal/issues";

describe("deterministic classifier", () => {
  it("maps deposit language to security_deposit", () => {
    expect(classifyIssue("How long to return my security deposit?")).toBe("security_deposit");
  });

  it("maps repair/condition language to habitability", () => {
    expect(classifyIssue("There is no heat and black mold")).toBe("habitability");
    expect(classifyIssue("plumbing is broken and leaking")).toBe("habitability");
  });

  it("maps entry language to entry", () => {
    expect(classifyIssue("My landlord entered without notice")).toBe("entry");
  });

  it("returns null when no issue matches", () => {
    expect(classifyIssue("when is the moon full")).toBeNull();
  });

  it("detects Bay Area jurisdictions and aliases, defaulting to CA", () => {
    expect(detectJurisdiction("I live in San Francisco")).toBe("san-francisco");
    expect(detectJurisdiction("my place in Oakland")).toBe("oakland");
    expect(detectJurisdiction("here in SF now")).toBe("san-francisco");
    expect(detectJurisdiction("somewhere in California")).toBe("CA");
  });

  it("flags emergencies and out-of-scope topics", () => {
    expect(isEmergency("my landlord changed the locks")).toBe(true);
    expect(isEmergency("how long to return my deposit")).toBe(false);
    expect(isOutOfScope("can my landlord evict me")).toBe(true);
    expect(isOutOfScope("how long to return my deposit")).toBe(false);
  });

  it("detects lease references", () => {
    expect(mentionsLease("my lease says I pay a cleaning fee")).toBe(true);
    expect(mentionsLease("general question")).toBe(false);
  });

  it("classifyDeterministic routes emergency, out_of_scope, and general", () => {
    expect(classifyDeterministic("landlord shut off my water", false).intent).toBe("emergency");
    expect(classifyDeterministic("can I be evicted", false).intent).toBe("out_of_scope");
    const general = classifyDeterministic("how long to return my deposit in Oakland", false);
    expect(general.intent).toBe("general");
    expect(general.issueId).toBe("security_deposit");
    expect(general.jurisdictionId).toBe("oakland");
  });

  it("marks lease questions as about_lease only when a lease is present", () => {
    expect(classifyDeterministic("my lease says I owe a cleaning fee from my deposit", false).intent).toBe("general");
    expect(classifyDeterministic("my lease says I owe a cleaning fee from my deposit", true).intent).toBe("about_lease");
  });
});
