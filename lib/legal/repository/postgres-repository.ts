import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { agencyContacts, cityOverlays, issues, jurisdictions, statutes } from "@/lib/db/schema";
import { STATE_JURISDICTION_ID, type Statute } from "@/lib/legal/data";
import { oldestVerified } from "@/lib/legal/repository/json-repository";
import type { AuthorityRepository, AuthorityResult } from "@/lib/legal/repository/types";

/**
 * Real-data backend. Authority is an EXACT relational lookup by issue +
 * jurisdiction; vectors are never used to decide what the law says. Mirrors the
 * JSON repository's resolution (city overlay/contact with statewide fallback).
 */
export class PostgresAuthorityRepository implements AuthorityRepository {
  async lookup(issueId: string, jurisdictionId: string): Promise<AuthorityResult | null> {
    const db = getDb();

    const issueRows = await db.select().from(issues).where(eq(issues.id, issueId)).limit(1);
    const issueRow = issueRows[0];
    if (!issueRow) return null;

    const issue = {
      id: issueRow.id,
      topic: issueRow.topic,
      label: issueRow.label,
      statuteSections: Array.isArray(issueRow.statuteSections) ? issueRow.statuteSections : [],
      keyParameters: (issueRow.keyParameters ?? {}) as Record<string, number | string>,
    };

    const statuteRows = issue.statuteSections.length
      ? await db.select().from(statutes).where(inArray(statutes.section, issue.statuteSections))
      : [];

    // Preserve the citation order declared on the issue.
    const bySection = new Map(statuteRows.map((s) => [s.section, s]));
    const statuteList: Statute[] = issue.statuteSections
      .map((section) => bySection.get(section))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .map((s) => ({
        section: s.section,
        code: s.code,
        title: s.title,
        topic: s.topic,
        effectiveDate: s.effectiveDate,
        lastVerified: s.lastVerified,
        sourceUrl: s.sourceUrl,
        fullText: s.fullText,
      }));

    const jrows = await db.select().from(jurisdictions).where(eq(jurisdictions.id, jurisdictionId)).limit(1);
    let jrow = jrows[0];
    if (!jrow) {
      const fallback = await db
        .select()
        .from(jurisdictions)
        .where(eq(jurisdictions.id, STATE_JURISDICTION_ID))
        .limit(1);
      jrow = fallback[0];
    }
    const jurisdiction = {
      id: jrow.id,
      level: jrow.level as "state" | "city",
      name: jrow.name,
      county: jrow.county ?? null,
    };

    const overlayRows = await db
      .select()
      .from(cityOverlays)
      .where(and(eq(cityOverlays.jurisdictionId, jurisdiction.id), eq(cityOverlays.issueId, issue.id)))
      .limit(1);
    const overlay = overlayRows[0]
      ? {
          jurisdictionId: overlayRows[0].jurisdictionId,
          issueId: overlayRows[0].issueId,
          ruleType: overlayRows[0].ruleType,
          value: overlayRows[0].value,
          sourceUrl: overlayRows[0].sourceUrl,
          effectiveDate: overlayRows[0].effectiveDate,
        }
      : null;

    const agencyContact = await this.resolveContact(jurisdiction.id, "code_enforcement");
    const legalAid = await this.resolveContact(STATE_JURISDICTION_ID, "legal_aid");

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

  private async resolveContact(jurisdictionId: string, purpose: string) {
    const db = getDb();
    const rows = await db
      .select()
      .from(agencyContacts)
      .where(and(eq(agencyContacts.jurisdictionId, jurisdictionId), eq(agencyContacts.purpose, purpose)))
      .limit(1);
    let row = rows[0];
    if (!row && jurisdictionId !== STATE_JURISDICTION_ID) {
      const fallback = await db
        .select()
        .from(agencyContacts)
        .where(and(eq(agencyContacts.jurisdictionId, STATE_JURISDICTION_ID), eq(agencyContacts.purpose, purpose)))
        .limit(1);
      row = fallback[0];
    }
    if (!row) return null;
    return { jurisdictionId: row.jurisdictionId, purpose: row.purpose, name: row.name, phone: row.phone ?? null, url: row.url ?? null };
  }
}
