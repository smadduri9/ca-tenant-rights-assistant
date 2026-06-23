/**
 * Split raw lease text into clause-sized chunks suitable for similarity search.
 * Pure and deterministic so it can be unit-tested. Prefers natural boundaries
 * (numbered sections, headings, blank lines) and falls back to sentence packing.
 */
const MIN_CLAUSE_CHARS = 40;
const MAX_CLAUSE_CHARS = 700;
const MAX_CLAUSES = 60;

function packSentences(text: string): string[] {
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z(])/);
  const out: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + " " + sentence).trim().length > MAX_CLAUSE_CHARS && current) {
      out.push(current.trim());
      current = sentence;
    } else {
      current = `${current} ${sentence}`.trim();
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

export function chunkIntoClauses(raw: string): string[] {
  const text = raw.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  if (!text) return [];

  // Split on blank lines and on numbered/sectioned clause markers.
  const rough = text
    .split(/\n{2,}|(?=\n\s*\d{1,3}[.)]\s)|(?=\n\s*(?:Section|SECTION|Article|ARTICLE)\s+\d+)/)
    .map((s) => s.replace(/\n+/g, " ").trim())
    .filter(Boolean);

  const clauses: string[] = [];
  for (const piece of rough) {
    if (piece.length <= MAX_CLAUSE_CHARS) {
      if (piece.length >= MIN_CLAUSE_CHARS) clauses.push(piece);
      else if (clauses.length > 0) clauses[clauses.length - 1] = `${clauses[clauses.length - 1]} ${piece}`.trim();
      else clauses.push(piece);
    } else {
      clauses.push(...packSentences(piece));
    }
  }

  return clauses.filter((c) => c.trim().length > 0).slice(0, MAX_CLAUSES);
}
