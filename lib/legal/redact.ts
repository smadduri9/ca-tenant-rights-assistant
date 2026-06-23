/**
 * Redact personally identifiable information from lease text BEFORE it is ever
 * sent to an LLM or surfaced. Best-effort and deliberately aggressive: it is
 * better to over-redact a lease clause than to leak a tenant's identity. Lease
 * text is also never persisted to disk/DB/Qdrant (see lease-store.ts).
 */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(\+?1[-.\s]?)?(\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}/g;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
// Street address like "123 Main St" / "4567 Oak Avenue Apt 2B".
const STREET_ADDRESS =
  /\b\d{1,6}\s+([A-Z][a-zA-Z]+\s){1,4}(Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Place|Pl|Way|Terrace|Ter|Circle|Cir)\b\.?(\s+(Apt|Apartment|Unit|Suite|Ste|#)\.?\s*\w+)?/gi;
const ZIP = /\b\d{5}(?:-\d{4})?\b/g;
// Signature / party label lines: "Tenant: Jane Doe", "Landlord Name: ..."
const SIGNATURE_LINE =
  /\b(Tenant|Landlord|Lessee|Lessor|Owner|Resident|Manager|Agent|Name|Signature|Signed by|By)\s*(Name)?\s*[:\-]\s*[^\n,]{1,60}/gi;

export function redact(text: string): string {
  return text
    .replace(EMAIL, "[REDACTED_EMAIL]")
    .replace(SSN, "[REDACTED_SSN]")
    .replace(PHONE, "[REDACTED_PHONE]")
    .replace(STREET_ADDRESS, "[REDACTED_ADDRESS]")
    .replace(SIGNATURE_LINE, (m) => {
      const label = m.split(/[:\-]/)[0].trim();
      return `${label}: [REDACTED_NAME]`;
    })
    .replace(ZIP, "[REDACTED_ZIP]");
}
