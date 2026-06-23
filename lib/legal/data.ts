import { z } from "zod";
import statutesData from "@/data/statutes.json";
import issuesData from "@/data/issues.json";
import jurisdictionsData from "@/data/jurisdictions.json";
import overlaysData from "@/data/city-overlays.json";
import contactsData from "@/data/agency-contacts.json";

/**
 * Single, runtime-validated loader for the bundled authoritative domain data.
 * A malformed data file fails fast at import. Both the offline JSON repository
 * and the Postgres seed script read from here so the two backends stay
 * byte-for-byte consistent.
 */

const StatuteSchema = z.object({
  section: z.string(),
  code: z.string(),
  title: z.string(),
  topic: z.string(),
  effective_date: z.string().nullable(),
  last_verified: z.string().nullable(),
  source_url: z.string(),
  full_text: z.string(),
});

const IssueSchema = z.object({
  id: z.string(),
  topic: z.string(),
  label: z.string(),
  statute_sections: z.array(z.string()),
  key_parameters: z.record(z.union([z.number(), z.string()])),
});

const JurisdictionSchema = z.object({
  id: z.string(),
  level: z.enum(["state", "city"]),
  name: z.string(),
  county: z.string().nullable(),
});

const OverlaySchema = z.object({
  jurisdiction_id: z.string(),
  issue_id: z.string(),
  rule_type: z.string(),
  value: z.string(),
  source_url: z.string(),
  effective_date: z.string().nullable(),
});

const ContactSchema = z.object({
  jurisdiction_id: z.string(),
  purpose: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  url: z.string().nullable(),
});

const statuteRows = z.object({ statutes: z.array(StatuteSchema) }).parse(statutesData).statutes;
const issueRows = z.object({ issues: z.array(IssueSchema) }).parse(issuesData).issues;
const jurisdictionRows = z.object({ jurisdictions: z.array(JurisdictionSchema) }).parse(jurisdictionsData).jurisdictions;
const overlayRows = z.object({ overlays: z.array(OverlaySchema) }).parse(overlaysData).overlays;
const contactRows = z.object({ contacts: z.array(ContactSchema) }).parse(contactsData).contacts;

export interface Statute {
  section: string;
  code: string;
  title: string;
  topic: string;
  effectiveDate: string | null;
  lastVerified: string | null;
  sourceUrl: string;
  fullText: string;
}

export interface Issue {
  id: string;
  topic: string;
  label: string;
  statuteSections: string[];
  keyParameters: Record<string, number | string>;
}

export interface Jurisdiction {
  id: string;
  level: "state" | "city";
  name: string;
  county: string | null;
}

export interface Overlay {
  jurisdictionId: string;
  issueId: string;
  ruleType: string;
  value: string;
  sourceUrl: string;
  effectiveDate: string | null;
}

export interface AgencyContact {
  jurisdictionId: string;
  purpose: string;
  name: string;
  phone: string | null;
  url: string | null;
}

export const STATUTES: Statute[] = statuteRows.map((s) => ({
  section: s.section,
  code: s.code,
  title: s.title,
  topic: s.topic,
  effectiveDate: s.effective_date,
  lastVerified: s.last_verified,
  sourceUrl: s.source_url,
  fullText: s.full_text,
}));

export const ISSUES: Issue[] = issueRows.map((i) => ({
  id: i.id,
  topic: i.topic,
  label: i.label,
  statuteSections: i.statute_sections,
  keyParameters: i.key_parameters,
}));

export const JURISDICTIONS: Jurisdiction[] = jurisdictionRows;

export const OVERLAYS: Overlay[] = overlayRows.map((o) => ({
  jurisdictionId: o.jurisdiction_id,
  issueId: o.issue_id,
  ruleType: o.rule_type,
  value: o.value,
  sourceUrl: o.source_url,
  effectiveDate: o.effective_date,
}));

export const AGENCY_CONTACTS: AgencyContact[] = contactRows.map((c) => ({
  jurisdictionId: c.jurisdiction_id,
  purpose: c.purpose,
  name: c.name,
  phone: c.phone,
  url: c.url,
}));

/** The statewide fallback jurisdiction id. */
export const STATE_JURISDICTION_ID = "CA";

export function getStatute(section: string): Statute | undefined {
  return STATUTES.find((s) => s.section === section);
}

export function getIssue(issueId: string): Issue | undefined {
  return ISSUES.find((i) => i.id === issueId);
}

export function getJurisdiction(id: string): Jurisdiction | undefined {
  return JURISDICTIONS.find((j) => j.id === id);
}
