/**
 * Refresh the authoritative statute text from the official California
 * Legislative Information site into the statutes table.
 *
 *   DATABASE_URL=... npm run ingest:statutes
 *
 * For each section in data/statute-sources.json: fetch the leginfo page,
 * extract the clean code text, and upsert it verbatim into `statutes` with
 * effective_date / last_verified / source_url. This is the authoritative,
 * quotable source. The bundled data/statutes.json is the offline equivalent and
 * is used by `npm run db:seed`; this script is for periodic currency refreshes.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { closeDb, getDb, hasDatabase } from "@/lib/db/client";
import { statutes } from "@/lib/db/schema";

interface SourceSection {
  section: string;
  sectionNum: string;
  topic: string;
  title: string;
  effective_date: string | null;
  last_verified: string | null;
}

const LEGINFO_BASE =
  "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml";

function buildUrl(lawCode: string, sectionNum: string): string {
  return `${LEGINFO_BASE}?lawCode=${lawCode}&sectionNum=${sectionNum}`;
}

/**
 * Best-effort extraction of the statutory body from the leginfo HTML. The
 * section text lives in a container div; we strip tags, decode a few common
 * entities, and collapse whitespace. The verbatim bundled JSON remains the
 * source of truth for offline mode.
 */
function extractStatuteText(html: string): string {
  const containerMatch =
    html.match(/<div[^>]*id="manylawsections"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i) ||
    html.match(/<div[^>]*id="codeLawSectionNoHead"[^>]*>([\s\S]*?)<\/div>/i);
  const region = containerMatch ? containerMatch[1] : html;

  const text = region
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<\/(p|div|br|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#8217;|&rsquo;/gi, "\u2019")
    .replace(/&#8220;|&ldquo;/gi, "\u201c")
    .replace(/&#8221;|&rdquo;/gi, "\u201d")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

async function loadSources(): Promise<{ lawCode: string; sections: SourceSection[] }> {
  const file = path.resolve("./data/statute-sources.json");
  const parsed = JSON.parse(await readFile(file, "utf8")) as {
    _meta?: { law_code?: string };
    sections?: SourceSection[];
  };
  return { lawCode: parsed._meta?.law_code ?? "CIV", sections: parsed.sections ?? [] };
}

async function main() {
  if (!hasDatabase()) {
    throw new Error("DATABASE_URL is not set. Start Postgres (npm run db:up) and set DATABASE_URL.");
  }

  const { lawCode, sections } = await loadSources();
  if (sections.length === 0) {
    throw new Error("No sections listed in data/statute-sources.json.");
  }

  const db = getDb();
  let ok = 0;
  for (const s of sections) {
    const url = buildUrl(lawCode, s.sectionNum);
    console.log(`Fetching ${s.section} -> ${url}`);
    let html: string;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      html = await res.text();
    } catch (err) {
      console.warn(`  skipped (${(err as Error).message})`);
      continue;
    }

    const fullText = extractStatuteText(html);
    if (!fullText || fullText.length < 40) {
      console.warn("  skipped (could not extract clean text; leave existing row untouched)");
      continue;
    }

    await db
      .insert(statutes)
      .values({
        section: s.section,
        code: lawCode,
        title: s.title,
        fullText,
        effectiveDate: s.effective_date,
        lastVerified: s.last_verified ?? new Date().toISOString().slice(0, 10),
        sourceUrl: url,
        topic: s.topic,
      })
      .onConflictDoUpdate({
        target: statutes.section,
        set: {
          title: s.title,
          fullText,
          effectiveDate: s.effective_date,
          lastVerified: s.last_verified ?? new Date().toISOString().slice(0, 10),
          sourceUrl: url,
          topic: s.topic,
        },
      });
    ok += 1;
  }

  console.log(`Statute ingestion complete: ${ok}/${sections.length} sections upserted.`);
  await closeDb();
}

main().catch(async (err) => {
  console.error(err);
  await closeDb();
  process.exit(1);
});
