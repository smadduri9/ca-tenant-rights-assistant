import {
  AGENCY_CONTACTS,
  ISSUES,
  JURISDICTIONS,
  OVERLAYS,
  STATE_JURISDICTION_ID,
  STATUTES,
  type Statute,
} from "@/lib/legal/data";
import type { AuthorityRepository, AuthorityResult } from "@/lib/legal/repository/types";

/**
 * Offline/CI backend backed by the bundled, validated JSON data. Used whenever
 * DATABASE_URL is unset. This is the source of truth for the eval cases.
 */
export class JsonAuthorityRepository implements AuthorityRepository {
  async lookup(issueId: string, jurisdictionId: string): Promise<AuthorityResult | null> {
    const issue = ISSUES.find((i) => i.id === issueId);
    if (!issue) return null;

    const statuteList: Statute[] = issue.statuteSections
      .map((section) => STATUTES.find((s) => s.section === section))
      .filter((s): s is Statute => Boolean(s));

    const jurisdiction =
      JURISDICTIONS.find((j) => j.id === jurisdictionId) ??
      JURISDICTIONS.find((j) => j.id === STATE_JURISDICTION_ID)!;

    const overlay =
      OVERLAYS.find((o) => o.jurisdictionId === jurisdiction.id && o.issueId === issue.id) ?? null;

    const agencyContact =
      AGENCY_CONTACTS.find((c) => c.jurisdictionId === jurisdiction.id && c.purpose === "code_enforcement") ??
      AGENCY_CONTACTS.find((c) => c.jurisdictionId === STATE_JURISDICTION_ID && c.purpose === "code_enforcement") ??
      null;

    const legalAid =
      AGENCY_CONTACTS.find((c) => c.jurisdictionId === STATE_JURISDICTION_ID && c.purpose === "legal_aid") ?? null;

    return {
      issue,
      statutes: statuteList,
      keyParameters: issue.keyParameters,
      jurisdiction,
      overlay,
      agencyContact,
      legalAid,
      lastVerified: oldestVerified(statuteList),
    };
  }
}

/** The most conservative "current as of" date across the cited statutes. */
export function oldestVerified(statuteList: Statute[]): string | null {
  const dates = statuteList.map((s) => s.lastVerified).filter((d): d is string => Boolean(d));
  if (dates.length === 0) return null;
  return dates.sort()[0];
}
