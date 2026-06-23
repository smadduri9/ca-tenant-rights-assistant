/**
 * Seed the authoritative domain data (statutes, issues, jurisdictions, city
 * overlays, agency contacts) into Postgres so real-data mode reproduces the
 * exact offline behavior. Statute text is seeded verbatim from the bundled
 * data/statutes.json; scripts/ingest-statutes.ts can later refresh it from
 * leginfo.
 *
 *   DATABASE_URL=... npm run db:seed
 */
import {
  AGENCY_CONTACTS,
  ISSUES,
  JURISDICTIONS,
  OVERLAYS,
  STATUTES,
} from "@/lib/legal/data";
import { closeDb, getDb, hasDatabase } from "@/lib/db/client";
import { agencyContacts, cityOverlays, issues, jurisdictions, statutes } from "@/lib/db/schema";

async function main() {
  if (!hasDatabase()) {
    throw new Error("DATABASE_URL is not set. Start Postgres (npm run db:up) and set DATABASE_URL.");
  }

  const db = getDb();

  for (const s of STATUTES) {
    await db
      .insert(statutes)
      .values({
        section: s.section,
        code: s.code,
        title: s.title,
        fullText: s.fullText,
        effectiveDate: s.effectiveDate,
        lastVerified: s.lastVerified,
        sourceUrl: s.sourceUrl,
        topic: s.topic,
      })
      .onConflictDoUpdate({
        target: statutes.section,
        set: {
          code: s.code,
          title: s.title,
          fullText: s.fullText,
          effectiveDate: s.effectiveDate,
          lastVerified: s.lastVerified,
          sourceUrl: s.sourceUrl,
          topic: s.topic,
        },
      });
  }

  for (const i of ISSUES) {
    await db
      .insert(issues)
      .values({
        id: i.id,
        topic: i.topic,
        label: i.label,
        statuteSections: i.statuteSections,
        keyParameters: i.keyParameters,
      })
      .onConflictDoUpdate({
        target: issues.id,
        set: { topic: i.topic, label: i.label, statuteSections: i.statuteSections, keyParameters: i.keyParameters },
      });
  }

  for (const j of JURISDICTIONS) {
    await db
      .insert(jurisdictions)
      .values({ id: j.id, level: j.level, name: j.name, county: j.county })
      .onConflictDoUpdate({ target: jurisdictions.id, set: { level: j.level, name: j.name, county: j.county } });
  }

  for (const o of OVERLAYS) {
    await db
      .insert(cityOverlays)
      .values({
        jurisdictionId: o.jurisdictionId,
        issueId: o.issueId,
        ruleType: o.ruleType,
        value: o.value,
        sourceUrl: o.sourceUrl,
        effectiveDate: o.effectiveDate,
      })
      .onConflictDoUpdate({
        target: [cityOverlays.jurisdictionId, cityOverlays.issueId, cityOverlays.ruleType],
        set: { value: o.value, sourceUrl: o.sourceUrl, effectiveDate: o.effectiveDate },
      });
  }

  for (const c of AGENCY_CONTACTS) {
    await db
      .insert(agencyContacts)
      .values({ jurisdictionId: c.jurisdictionId, purpose: c.purpose, name: c.name, phone: c.phone, url: c.url })
      .onConflictDoUpdate({
        target: [agencyContacts.jurisdictionId, agencyContacts.purpose],
        set: { name: c.name, phone: c.phone, url: c.url },
      });
  }

  console.log(
    `Seeded: ${STATUTES.length} statutes, ${ISSUES.length} issues, ${JURISDICTIONS.length} jurisdictions, ${OVERLAYS.length} overlays, ${AGENCY_CONTACTS.length} contacts.`,
  );
  await closeDb();
}

main().catch(async (err) => {
  console.error(err);
  await closeDb();
  process.exit(1);
});
