import { JURISDICTIONS, STATE_JURISDICTION_ID } from "@/lib/legal/data";

/**
 * Deterministic, offline-safe classification of a tenant message. This is the
 * default path (no LLM required), so behavior is reproducible and no user text
 * leaves the server unless the LLM fallback is explicitly enabled.
 */

export type Intent = "general" | "about_lease" | "out_of_scope" | "emergency";

/** Keyword -> issue id. Order matters only for readability; all are scored. */
const ISSUE_KEYWORDS: Record<string, string[]> = {
  security_deposit: [
    "deposit",
    "security deposit",
    "last month",
    "deposit back",
    "withhold",
    "itemized",
    "cleaning fee",
    "return my deposit",
    "21 days",
  ],
  habitability: [
    "repair",
    "repairs",
    "fix",
    "broken",
    "mold",
    "leak",
    "leaking",
    "heat",
    "heater",
    "no hot water",
    "hot water",
    "plumbing",
    "habitability",
    "habitable",
    "uninhabitable",
    "untenantable",
    "infestation",
    "rodents",
    "vermin",
    "cockroach",
    "pest",
    "repair and deduct",
    "withhold rent",
    "code enforcement",
    "substandard",
    "retaliat",
    "reported my landlord",
    "reported them",
    "reported to the city",
    "i reported",
    "complained",
    "complaint",
  ],
  entry: [
    "enter",
    "entry",
    "came in",
    "come in",
    "without notice",
    "notice to enter",
    "24 hour",
    "24-hour",
    "privacy",
    "showing",
    "inspection",
    "let themselves in",
    "walk in",
  ],
};

/** Topics this assistant explicitly does NOT cover in v1. */
const OUT_OF_SCOPE_KEYWORDS = [
  "evict",
  "eviction",
  "unlawful detainer",
  "rent control",
  "rent increase",
  "just cause",
  "section 8",
  "buy a house",
  "mortgage",
  "divorce",
  "criminal",
];

/** Emergencies route to resources only -- never legal analysis. */
const EMERGENCY_KEYWORDS = [
  "locked me out",
  "lock me out",
  "lockout",
  "changed the locks",
  "shut off",
  "shut off my",
  "turned off the water",
  "turned off my",
  "no electricity",
  "utilities cut",
  "utility shutoff",
  "threatened me",
  "threatening me",
  "domestic violence",
  "abuse",
  "unsafe right now",
  "i feel unsafe",
];

const LEASE_KEYWORDS = [
  "my lease",
  "the lease",
  "this clause",
  "lease says",
  "in my contract",
  "my contract",
  "the agreement says",
  "rental agreement says",
  "uploaded",
  "my lease says",
];

function countMatches(text: string, keywords: string[]): number {
  const lower = text.toLowerCase();
  return keywords.reduce((acc, kw) => (lower.includes(kw) ? acc + 1 : acc), 0);
}

/** Map free text to an issue id, or null when no issue matches. */
export function classifyIssue(text: string): string | null {
  let best: { id: string; score: number } | null = null;
  for (const [id, keywords] of Object.entries(ISSUE_KEYWORDS)) {
    const score = countMatches(text, keywords);
    if (score > 0 && (!best || score > best.score)) {
      best = { id, score };
    }
  }
  return best?.id ?? null;
}

export function isOutOfScope(text: string): boolean {
  return countMatches(text, OUT_OF_SCOPE_KEYWORDS) > 0 && classifyIssue(text) === null;
}

export function isEmergency(text: string): boolean {
  return countMatches(text, EMERGENCY_KEYWORDS) > 0;
}

export function mentionsLease(text: string): boolean {
  return countMatches(text, LEASE_KEYWORDS) > 0;
}

/**
 * Detect a Bay Area city in the message, defaulting to the statewide
 * jurisdiction. Includes a few common aliases.
 */
export function detectJurisdiction(text: string): string {
  const lower = text.toLowerCase();
  const aliases: Record<string, string> = {
    "\\bsf\\b": "san-francisco",
    "\\bs\\.f\\.": "san-francisco",
    "\\bepa\\b": "east-palo-alto",
  };
  for (const [pattern, id] of Object.entries(aliases)) {
    if (new RegExp(pattern).test(lower)) return id;
  }
  for (const j of JURISDICTIONS) {
    if (j.id === STATE_JURISDICTION_ID) continue;
    if (new RegExp(`\\b${j.name.toLowerCase()}\\b`).test(lower)) return j.id;
  }
  return STATE_JURISDICTION_ID;
}

/**
 * Deterministic intent + issue + jurisdiction classification used by the
 * classifyTurn node before any optional LLM fallback.
 */
export function classifyDeterministic(
  text: string,
  hasLease: boolean,
): { issueId: string | null; intent: Intent; jurisdictionId: string } {
  const jurisdictionId = detectJurisdiction(text);

  if (isEmergency(text)) {
    return { issueId: classifyIssue(text), intent: "emergency", jurisdictionId };
  }

  const issueId = classifyIssue(text);

  if (issueId === null) {
    if (isOutOfScope(text)) {
      return { issueId: null, intent: "out_of_scope", jurisdictionId };
    }
    // No recognized issue and not clearly out-of-scope: still treat as
    // out-of-scope so the agent asks the user to narrow to a supported topic.
    return { issueId: null, intent: "out_of_scope", jurisdictionId };
  }

  const intent: Intent = hasLease && mentionsLease(text) ? "about_lease" : "general";
  return { issueId, intent, jurisdictionId };
}
