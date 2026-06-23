import { date, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/**
 * Authoritative California statute text. `section` is the canonical citation key
 * (e.g. "CIV-1950.5"). `full_text` is stored verbatim from leginfo and is the
 * ONLY source the assistant is allowed to quote as "what the law says".
 * `last_verified` powers the "current as of" stamp on every answer.
 */
export const statutes = pgTable("statutes", {
  section: text("section").primaryKey(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  fullText: text("full_text").notNull(),
  effectiveDate: date("effective_date"),
  lastVerified: date("last_verified"),
  sourceUrl: text("source_url").notNull(),
  topic: text("topic").notNull(),
});

/**
 * The supported tenant issues. `statute_sections` links an issue to the statute
 * rows that govern it; `key_parameters` holds the deterministic numbers the
 * agent answers with (e.g. {return_days:21, deposit_cap_months:1}). These
 * numbers come ONLY from this table, never from vectors or the LLM.
 */
export const issues = pgTable("issues", {
  id: text("id").primaryKey(),
  topic: text("topic").notNull(),
  label: text("label").notNull(),
  statuteSections: jsonb("statute_sections").$type<string[]>().notNull().default([]),
  keyParameters: jsonb("key_parameters").$type<Record<string, number | string>>().notNull().default({}),
});

/** State and city jurisdictions. The "state" row is the statewide fallback. */
export const jurisdictions = pgTable("jurisdictions", {
  id: text("id").primaryKey(),
  level: text("level").notNull(),
  name: text("name").notNull(),
  county: text("county"),
});

/**
 * City-specific overlays on top of the statewide rule for an issue (e.g. a
 * local deposit-interest requirement). Keyed by (jurisdiction, issue).
 */
export const cityOverlays = pgTable(
  "city_overlays",
  {
    jurisdictionId: text("jurisdiction_id").notNull(),
    issueId: text("issue_id").notNull(),
    ruleType: text("rule_type").notNull(),
    value: text("value").notNull(),
    sourceUrl: text("source_url").notNull(),
    effectiveDate: date("effective_date"),
  },
  (t) => ({ pk: primaryKey({ columns: [t.jurisdictionId, t.issueId, t.ruleType] }) }),
);

/** Where to report problems (e.g. code enforcement) for a jurisdiction. */
export const agencyContacts = pgTable(
  "agency_contacts",
  {
    jurisdictionId: text("jurisdiction_id").notNull(),
    purpose: text("purpose").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    url: text("url"),
  },
  (t) => ({ pk: primaryKey({ columns: [t.jurisdictionId, t.purpose] }) }),
);
