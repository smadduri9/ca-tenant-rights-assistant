import { describe, expect, it } from "vitest";
import { redact } from "@/lib/legal/redact";

describe("PII redaction", () => {
  it("redacts emails, phones, SSNs, and addresses", () => {
    const input =
      "Tenant: Jane Doe, email jane.doe@example.com, phone (415) 555-1234, SSN 123-45-6789, at 123 Main Street Apt 4.";
    const out = redact(input);
    expect(out).not.toContain("jane.doe@example.com");
    expect(out).not.toContain("555-1234");
    expect(out).not.toContain("123-45-6789");
    expect(out).not.toContain("123 Main Street");
    expect(out).toContain("[REDACTED_EMAIL]");
    expect(out).toContain("[REDACTED_NAME]");
  });

  it("keeps the legal substance of a clause", () => {
    const input = "The security deposit of one month's rent is nonrefundable.";
    expect(redact(input)).toContain("nonrefundable");
  });
});
