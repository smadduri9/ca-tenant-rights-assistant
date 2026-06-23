/**
 * Ingest official, free self-help guides (CA Courts, HCD) into Qdrant for RAG.
 *
 *   QDRANT_URL=http://localhost:6333 npm run ingest:guides
 *
 * For each source in data/guide-sources.json: download the PDF (or HTML page),
 * extract text, chunk it, embed each chunk locally with Transformers.js, and
 * upsert the vectors + payload into the guides collection. No paid APIs are
 * used. These vectors only ground plain-language wording and citations -- the
 * authoritative rule always comes from the quoted statute + key parameters.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { embed, embeddingDimension } from "@/lib/embeddings";
import { collectionName, ensureCollection, getQdrant, hasQdrant } from "@/lib/qdrant";

interface GuideSource {
  guideName: string;
  topic: string;
  url: string;
}

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 150;
const UPSERT_BATCH = 64;

function chunkText(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  const step = CHUNK_SIZE - CHUNK_OVERLAP;
  for (let i = 0; i < clean.length; i += step) {
    chunks.push(clean.slice(i, i + CHUNK_SIZE));
    if (i + CHUNK_SIZE >= clean.length) break;
  }
  return chunks;
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<\/(p|div|br|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function loadSources(): Promise<GuideSource[]> {
  const file = path.resolve("./data/guide-sources.json");
  const parsed = JSON.parse(await readFile(file, "utf8")) as { documents?: GuideSource[] };
  return parsed.documents ?? [];
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  const contentType = res.headers.get("content-type") ?? "";
  if (url.toLowerCase().endsWith(".pdf") || contentType.includes("pdf")) {
    const buf = new Uint8Array(await res.arrayBuffer());
    const pdf = await getDocumentProxy(buf);
    const { text } = await extractText(pdf, { mergePages: true });
    return Array.isArray(text) ? text.join("\n") : text;
  }
  return htmlToText(await res.text());
}

async function main() {
  if (!hasQdrant()) {
    throw new Error("QDRANT_URL is not set. Start Qdrant (npm run db:up) and set QDRANT_URL.");
  }

  const sources = await loadSources();
  if (sources.length === 0) {
    throw new Error("No documents listed in data/guide-sources.json.");
  }

  const dim = await embeddingDimension();
  await ensureCollection(dim);
  const qdrant = getQdrant();
  const collection = collectionName();

  let total = 0;
  for (const source of sources) {
    console.log(`Fetching: ${source.guideName}`);
    let text: string;
    try {
      text = await fetchText(source.url);
    } catch (err) {
      console.warn(`  skipped (${(err as Error).message})`);
      continue;
    }

    const chunks = chunkText(text);
    console.log(`  ${chunks.length} chunks`);

    let batch: { id: string; vector: number[]; payload: Record<string, string> }[] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      await qdrant.upsert(collection, { points: batch });
      batch = [];
    };

    for (let i = 0; i < chunks.length; i += 1) {
      const vector = await embed(chunks[i]);
      batch.push({
        id: randomUUID(),
        vector,
        payload: {
          text: chunks[i],
          source_url: source.url,
          guide_name: source.guideName,
          section: `chunk-${i + 1}`,
          topic: source.topic,
        },
      });
      if (batch.length >= UPSERT_BATCH) await flush();
    }
    await flush();
    total += chunks.length;
  }

  console.log(`Guide ingestion complete: ${total} chunks across ${sources.length} documents.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
