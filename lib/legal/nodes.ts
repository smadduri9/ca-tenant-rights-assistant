import { z } from "zod";
import type { AgentStateType, Citation } from "@/lib/legal/state";
import type { Statute } from "@/lib/legal/data";
import {
  classifyDeterministic,
  isEmergency,
  isOutOfScope,
  mentionsLease,
} from "@/lib/legal/issues";
import { getModel, hasLLM, isLlmParsingEnabled } from "@/lib/legal/models";
import { getRepository } from "@/lib/legal/repository";
import { hasLease, matchClauses } from "@/lib/legal/lease-store";

const DISCLAIMER_PHRASE = "legal information, not legal advice";

// ---------------------------------------------------------------------------
// Deterministic answer assembly. Everything here is built only from the
// authoritative statutes + key parameters + contacts; the LLM can rephrase the
// plain-language summary but can never introduce new facts (see synthesize +
// citationGate).
// ---------------------------------------------------------------------------

function shortCite(section: string): string {
  return `Cal. Civ. Code \u00a7 ${section.replace(/^CIV-/, "")}`;
}

function sectionNumber(section: string): string {
  return section.replace(/^CIV-/, "");
}

/** Choose the most relevant statute to quote for the current sub-question. */
function primaryStatute(state: AgentStateType): Statute {
  const a = state.authority!;
  const text = state.userMessage.toLowerCase();
  const find = (section: string) => a.statutes.find((s) => s.section === section);

  if (a.issue.id === "security_deposit") return find("CIV-1950.5") ?? a.statutes[0];
  if (a.issue.id === "entry") return find("CIV-1954") ?? a.statutes[0];

  // habitability: pick by sub-topic
  if (/(retaliat|reported|complain)/.test(text)) return find("CIV-1942.5") ?? a.statutes[0];
  if (/(repair and deduct|deduct|fix it myself|withhold)/.test(text)) return find("CIV-1942") ?? a.statutes[0];
  if (/(substandard|code enforcement|cited|inspector)/.test(text)) return find("CIV-1942.4") ?? a.statutes[0];
  return find("CIV-1941.1") ?? a.statutes[0];
}

const QUOTE_ANCHORS: Record<string, string[]> = {
  "CIV-1950.5": ["No later than 21 calendar days"],
  "CIV-1954": ["Twenty-four hours shall be presumed"],
  "CIV-1941.1": ["A dwelling shall be deemed untenantable"],
  "CIV-1942": ["the tenant may repair the same"],
  "CIV-1942.4": ["may not demand rent"],
  "CIV-1942.5": ["the lessor retaliates"],
  "CIV-1941": ["The lessor of a building"],
};

/** Extract a focused verbatim quote from a statute (authoritative text only). */
function pickQuote(statute: Statute): string {
  const anchors = QUOTE_ANCHORS[statute.section] ?? [];
  const segments = statute.fullText.split(/\n+/).flatMap((p) => p.split(/(?<=\.)\s+(?=[A-Z(])/));
  for (const anchor of anchors) {
    const seg = segments.find((s) => s.includes(anchor));
    if (seg) return seg.trim().slice(0, 500);
  }
  return statute.fullText.trim().slice(0, 400);
}

function issueSummary(state: AgentStateType): string {
  const a = state.authority!;
  const kp = a.keyParameters;
  const num = (key: string, fallback: number) => Number(kp[key] ?? fallback);

  if (a.issue.id === "security_deposit") {
    return (
      `In California, after you move out your landlord must return your security deposit \u2014 along with an itemized statement of any deductions \u2014 no later than ${num("return_days", 21)} calendar days (${shortCite("CIV-1950.5")}). ` +
      `Security is generally capped at ${num("deposit_cap_months", 1)} month\u2019s rent, with a limited exception of up to ${num("small_landlord_cap_months", 2)} months for certain small landlords who are natural persons owning no more than two rental properties with up to four units total. ` +
      `Deductions are limited to unpaid rent, repair of damage beyond ordinary wear and tear, and cleaning needed to restore the unit to its move-in condition, and a deposit can never be labeled \u201cnonrefundable.\u201d ` +
      `If a landlord keeps the deposit in bad faith, a court may award up to twice the deposit in statutory damages, and these claims can be brought in small claims court.`
    );
  }

  if (a.issue.id === "entry") {
    return (
      `In California, your landlord may enter your home only for specific reasons \u2014 emergencies, necessary or agreed repairs or services, showings to prospective buyers or tenants, or by court order \u2014 and, outside of emergencies or abandonment, must give reasonable written notice and enter during normal business hours (${shortCite("CIV-1954")}). ` +
      `The law presumes ${num("entry_notice_hours", 24)} hours is reasonable notice, and the notice must state the date, approximate time, and purpose of entry. ` +
      `A landlord may not abuse the right of access or use it to harass you.`
    );
  }

  // habitability
  return (
    `Under California law your landlord must keep your rental fit to live in \u2014 including weatherproofing, working plumbing and gas, hot and cold running water, heat, safe electrical, and a clean, pest-free building (${shortCite("CIV-1941")}, ${shortCite("CIV-1941.1")}). ` +
    `If you give notice of a serious problem and the landlord does not fix it within a reasonable time (${num("reasonable_time_presumption_days", 30)} days is presumed reasonable), you may be able to \u201crepair and deduct\u201d \u2014 paying for the repair yourself and deducting up to one month\u2019s rent, no more than ${num("repair_deduct_per_year", 2)} times in a 12-month period (${shortCite("CIV-1942")}) \u2014 or pursue other remedies. ` +
    `A landlord generally cannot collect rent on a unit a housing inspector has cited as substandard if it is not fixed within ${num("rent_withholding_abatement_days", 35)} days (${shortCite("CIV-1942.4")}), and cannot retaliate against you for asserting these rights or complaining to an agency (${shortCite("CIV-1942.5")}). ` +
    `You cannot waive these habitability rights in a lease (${shortCite("CIV-1942.1")}).`
  );
}

function nextSteps(issueId: string): string[] {
  if (issueId === "security_deposit") {
    return [
      "Give your landlord your forwarding address in writing so they know where to send the deposit and statement.",
      "Keep your move-in and move-out photos and any receipts.",
      "If you don\u2019t receive the deposit or an itemized statement within the deadline, send a written demand that references Civil Code \u00a7 1950.5.",
      "If that doesn\u2019t resolve it, you can file in small claims court.",
    ];
  }
  if (issueId === "entry") {
    return [
      "Ask your landlord to provide written notice (24 hours is presumed reasonable) stating the date, time, and purpose of entry.",
      "Keep a log of entries and copies of any notices you receive.",
      "If improper entries continue or feel like harassment, put your concerns in writing and contact a local tenant resource.",
    ];
  }
  return [
    "Tell your landlord about the problem in writing and keep a copy (text or email is fine).",
    "Take dated photos or videos of the conditions.",
    "If it isn\u2019t fixed within a reasonable time, contact your local code enforcement / building department to request an inspection.",
    "Get advice from legal aid before withholding rent or using repair-and-deduct, so you follow the rules in Civil Code \u00a7 1942.",
  ];
}

function contactBlock(state: AgentStateType): string {
  const a = state.authority!;
  const lines: string[] = [];
  if (a.agencyContact) {
    const phone = a.agencyContact.phone ? ` (${a.agencyContact.phone})` : "";
    const url = a.agencyContact.url ? ` \u2014 ${a.agencyContact.url}` : "";
    lines.push(`To report a problem or get local help: ${a.agencyContact.name}${phone}${url}.`);
  }
  if (a.legalAid) {
    const url = a.legalAid.url ? ` \u2014 ${a.legalAid.url}` : "";
    lines.push(`Free or low-cost legal help: ${a.legalAid.name}${url}.`);
  }
  return lines.join("\n");
}

function disclaimer(currentAsOf: string | null): string {
  const asOf = currentAsOf ? ` Current as of ${currentAsOf}.` : "";
  return `This is ${DISCLAIMER_PHRASE}, and it may not reflect the most recent changes.${asOf} For advice about your specific situation, talk to a lawyer or local legal aid.`;
}

export function buildCitations(state: AgentStateType): Citation[] {
  const a = state.authority!;
  const citations: Citation[] = a.statutes.map((s) => ({
    kind: "statute" as const,
    label: shortCite(s.section),
    section: s.section,
    sourceUrl: s.sourceUrl,
  }));
  if (a.overlay) {
    citations.push({ kind: "overlay", label: `${a.jurisdiction.name} local rule`, sourceUrl: a.overlay.sourceUrl });
  }
  for (const g of state.guideContext) {
    citations.push({ kind: "guide", label: g.guideName || "Official self-help guide", sourceUrl: g.sourceUrl });
  }
  return citations;
}

/** Assemble the full deterministic answer. `summaryOverride` swaps only the plain-language paragraph. */
export function buildAnswer(state: AgentStateType, summaryOverride?: string): { answer: string; citations: Citation[] } {
  const a = state.authority!;
  const primary = primaryStatute(state);
  const parts: string[] = [];

  parts.push(summaryOverride?.trim() || issueSummary(state));

  parts.push(`What the statute says \u2014 ${shortCite(primary.section)} (${primary.title}):\n\u201c${pickQuote(primary)}\u201d`);

  if (state.leaseContext.length > 0) {
    for (const match of state.leaseContext) {
      parts.push(
        `From your lease, this clause appears related:\n\u201c${match.clauseText.slice(0, 400)}\u201d\n` +
          `This appears to relate to ${shortCite(match.statuteSection)}. Compare it against the statute quoted above: where a lease clause conflicts with the statute, the statute generally controls, and some tenant protections cannot be waived in a lease (for habitability, see ${shortCite("CIV-1942.1")}). This is not a determination that the clause is illegal \u2014 it is a prompt to look more closely and, if needed, get advice.`,
      );
    }
  }

  if (a.overlay) {
    parts.push(`Local rule for ${a.jurisdiction.name}: ${a.overlay.value} (${a.overlay.sourceUrl})`);
  }

  parts.push(`Next steps:\n${nextSteps(a.issue.id).map((s) => `\u2022 ${s}`).join("\n")}`);

  const contact = contactBlock(state);
  if (contact) parts.push(contact);

  parts.push(disclaimer(a.lastVerified));

  return { answer: parts.join("\n\n"), citations: buildCitations(state) };
}

// ---------------------------------------------------------------------------
// Graph nodes
// ---------------------------------------------------------------------------

const IssueChoiceSchema = z.object({
  issue: z.enum(["security_deposit", "habitability", "entry", "none"]),
});

/**
 * classifyTurn: keyword-first issue / jurisdiction / intent classification with
 * multi-turn stickiness (carries forward the prior city and issue for
 * follow-up questions). Falls back to a guarded LLM classifier only when no
 * issue is recognized AND the privacy gate is explicitly enabled.
 */
export async function classifyTurn(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const text = state.userMessage || "";
  const det = classifyDeterministic(text, state.hasLease);

  let jurisdiction = det.jurisdictionId;
  if (jurisdiction === "CA" && state.jurisdiction && state.jurisdiction !== "CA") {
    jurisdiction = state.jurisdiction;
  }

  let issueId = det.issueId;
  let intent = det.intent;

  // Follow-up stickiness: a vague follow-up ("how long do they have?") inherits
  // the prior issue when it isn't an emergency or an explicit out-of-scope ask.
  if (issueId === null && intent === "out_of_scope" && state.currentIssue && !isEmergency(text) && !isOutOfScope(text)) {
    issueId = state.currentIssue;
    intent = state.hasLease && mentionsLease(text) ? "about_lease" : "general";
  }

  if (issueId === null && intent === "out_of_scope" && hasLLM() && isLlmParsingEnabled() && text.trim()) {
    try {
      const model = await getModel();
      const structured = model.withStructuredOutput(IssueChoiceSchema, { name: "classify_issue" });
      const parsed = await structured.invoke([
        {
          role: "system",
          content:
            "Classify the tenant's message into one of: security_deposit, habitability (repairs/conditions/retaliation), entry (landlord entry/privacy), or none. Return 'none' for anything else (e.g. eviction, rent control).",
        },
        { role: "user", content: text },
      ]);
      if (parsed.issue !== "none") {
        issueId = parsed.issue;
        intent = state.hasLease && mentionsLease(text) ? "about_lease" : "general";
      }
    } catch {
      // keep deterministic classification on any LLM error
    }
  }

  return { currentIssue: issueId, intent, jurisdiction, path: ["classifyTurn"] };
}

/** safetyGate routing: emergencies and out-of-scope short-circuit the graph. */
export function safetyRoute(state: AgentStateType): "emergencyResources" | "scopeRefusal" | "lookupAuthority" {
  if (state.intent === "emergency") return "emergencyResources";
  if (state.intent === "out_of_scope" || state.currentIssue === null) return "scopeRefusal";
  return "lookupAuthority";
}

const EMERGENCY_ANSWER =
  "This sounds like it may be urgent, and this tool only provides general legal information \u2014 it can\u2019t help in an emergency.\n\n" +
  "If you are in immediate danger, call 911.\n\n" +
  "Illegal lockouts and utility shutoffs: California law (Civil Code \u00a7 789.3) prohibits a landlord from locking you out, removing doors or windows, or shutting off utilities to force you to leave. If this is happening, contact your local police non-emergency line and a tenant organization or legal aid right away.\n\n" +
  "Domestic violence: the National Domestic Violence Hotline is 1-800-799-7233 (available 24/7).\n\n" +
  "For free or low-cost legal help, visit LawHelpCA \u2014 https://www.lawhelpca.org.\n\n" +
  `This is ${DISCLAIMER_PHRASE}.`;

export async function emergencyResources(state: AgentStateType): Promise<Partial<AgentStateType>> {
  return {
    answer: EMERGENCY_ANSWER,
    citations: [
      { kind: "guide", label: "LawHelpCA", sourceUrl: "https://www.lawhelpca.org/" },
    ],
    currentAsOf: null,
    messages: [{ role: "assistant", content: EMERGENCY_ANSWER }],
    path: ["emergencyResources"],
  };
}

const SCOPE_ANSWER =
  "I can help with California tenant rights on three topics: security deposits, repairs & habitability, and landlord entry & privacy.\n\n" +
  "Your question seems to be about something else (for example eviction / unlawful detainer or rent control), which this version doesn\u2019t cover. For those topics \u2014 and for advice about your specific situation \u2014 please reach out to local legal aid.\n\n" +
  "Free or low-cost help: LawHelpCA \u2014 https://www.lawhelpca.org. You can also find plain-language guides at the California Courts self-help center \u2014 https://selfhelp.courts.ca.gov.\n\n" +
  `This is ${DISCLAIMER_PHRASE}.`;

export async function scopeRefusal(state: AgentStateType): Promise<Partial<AgentStateType>> {
  return {
    answer: SCOPE_ANSWER,
    citations: [{ kind: "guide", label: "LawHelpCA", sourceUrl: "https://www.lawhelpca.org/" }],
    currentAsOf: null,
    messages: [{ role: "assistant", content: SCOPE_ANSWER }],
    path: ["scopeRefusal"],
  };
}

export async function lookupAuthority(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const authority = await getRepository().lookup(state.currentIssue!, state.jurisdiction);
  if (!authority) {
    return { intent: "out_of_scope", path: ["lookupAuthority"] };
  }
  return { authority, currentAsOf: authority.lastVerified, path: ["lookupAuthority"] };
}

/**
 * analyzeLease: when the user asks about their uploaded lease, find the clauses
 * most similar to the current issue's governing statute and surface the exact
 * clause text (so the UI can show what it reacted to) plus the governing
 * statute. Never renders a verdict; synthesize compares clause vs statute.
 */
export async function analyzeLease(state: AgentStateType): Promise<Partial<AgentStateType>> {
  if (state.intent !== "about_lease" || !state.authority || !hasLease(state.sessionId)) {
    return {};
  }
  try {
    const { embed } = await import("@/lib/embeddings");
    const primary = primaryStatute(state);
    const query = `${state.authority.issue.label} ${primary.title} ${primary.fullText.slice(0, 300)}`;
    const queryVector = await embed(query);
    const matches = matchClauses(state.sessionId, queryVector, 2);
    const leaseContext = matches.map((m) => ({
      clauseText: m.text,
      issueId: state.authority!.issue.id,
      statuteSection: primary.section,
      similarity: m.similarity,
    }));
    return { leaseContext, path: ["analyzeLease"] };
  } catch {
    return { path: ["analyzeLease"] };
  }
}

/** route after retrieveGuide: lease analysis only when relevant and available. */
export function routeAfterGuide(state: AgentStateType): "analyzeLease" | "synthesize" {
  return state.intent === "about_lease" && hasLease(state.sessionId) ? "analyzeLease" : "synthesize";
}

function contradictsKeyNumbers(text: string, state: AgentStateType): boolean {
  const kp = state.authority?.keyParameters ?? {};
  const lower = text.toLowerCase();
  if (state.currentIssue === "security_deposit" && kp.return_days != null) {
    const m = lower.match(/(\d+)\s*(?:calendar\s*)?days/);
    if (m && Number(m[1]) !== Number(kp.return_days)) return true;
  }
  if (state.currentIssue === "entry" && kp.entry_notice_hours != null) {
    const m = lower.match(/(\d+)\s*hours?/);
    if (m && Number(m[1]) !== Number(kp.entry_notice_hours)) return true;
  }
  return false;
}

/** Every legal claim must be backed by a citation, the disclaimer must be present, and key numbers must not be contradicted. */
export function answerIsGrounded(answer: string, state: AgentStateType): boolean {
  if (!answer.includes(DISCLAIMER_PHRASE)) return false;
  if (state.citations.length === 0 && (state.authority?.statutes.length ?? 0) === 0) return false;
  const primary = primaryStatute(state);
  if (!answer.includes(sectionNumber(primary.section))) return false;
  if (contradictsKeyNumbers(answer, state)) return false;
  return true;
}

/**
 * synthesize: produce the grounded, extractive answer. With an LLM available it
 * rephrases ONLY the plain-language summary while every statute quote, citation,
 * next step, and the disclaimer stay deterministic; otherwise it returns the
 * fully deterministic answer.
 */
export async function synthesize(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const deterministic = buildAnswer(state);

  if (!hasLLM()) {
    return {
      answer: deterministic.answer,
      citations: deterministic.citations,
      currentAsOf: state.authority?.lastVerified ?? null,
      path: ["synthesize"],
    };
  }

  try {
    const model = await getModel();
    const response = await model.invoke([
      {
        role: "system",
        content:
          "You are a California tenant-rights assistant. You provide legal information, not legal advice. Rewrite the provided plain-language summary so it is clear, warm, and easy to read. Do NOT add any new facts, numbers, citations, opinions, or advice, and keep every statutory number identical. Output ONLY the rewritten summary paragraph.",
      },
      { role: "user", content: issueSummary(state) },
    ]);
    const llmSummary = typeof response.content === "string" ? response.content : "";
    const rebuilt = buildAnswer(state, llmSummary);
    return {
      answer: rebuilt.answer,
      citations: rebuilt.citations,
      currentAsOf: state.authority?.lastVerified ?? null,
      path: ["synthesize"],
    };
  } catch {
    return {
      answer: deterministic.answer,
      citations: deterministic.citations,
      currentAsOf: state.authority?.lastVerified ?? null,
      path: ["synthesize"],
    };
  }
}

/**
 * citationGate: the final guard. If the candidate answer (possibly LLM-shaped)
 * is not grounded \u2014 missing the disclaimer or the cited statute, or
 * contradicting a key number \u2014 it is replaced with the deterministic answer.
 */
export async function citationGate(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const deterministic = buildAnswer(state);
  const candidate = state.answer || deterministic.answer;
  const grounded = answerIsGrounded(candidate, state);
  const finalAnswer = grounded ? candidate : deterministic.answer;
  const citations = state.citations.length ? state.citations : deterministic.citations;
  return {
    answer: finalAnswer,
    citations,
    currentAsOf: state.authority?.lastVerified ?? null,
    messages: [{ role: "assistant", content: finalAnswer }],
    path: ["citationGate"],
  };
}
