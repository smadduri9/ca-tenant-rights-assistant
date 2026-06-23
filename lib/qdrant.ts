import { QdrantClient } from "@qdrant/js-client-rest";

/**
 * Qdrant wrapper for RAG over official self-help guides (CA Courts, HCD). The
 * vectors here are used only for plain-language grounding and citations; the
 * authoritative statement of what the law says always comes from the relational
 * statute / key-parameter lookup, never from these vectors.
 */
const COLLECTION = process.env.QDRANT_COLLECTION_GUIDES || "tenant_guides";

let client: QdrantClient | null = null;

export function hasQdrant(): boolean {
  return Boolean(process.env.QDRANT_URL);
}

export function collectionName(): string {
  return COLLECTION;
}

export function getQdrant(): QdrantClient {
  const url = process.env.QDRANT_URL;
  if (!url) {
    throw new Error("QDRANT_URL is not set; cannot use the Qdrant backend.");
  }
  if (!client) {
    client = new QdrantClient({ url, apiKey: process.env.QDRANT_API_KEY });
  }
  return client;
}

/** Create the collection if it does not exist (idempotent). */
export async function ensureCollection(dim: number): Promise<void> {
  const qdrant = getQdrant();
  const existing = await qdrant.getCollections();
  if (existing.collections.some((c) => c.name === COLLECTION)) return;
  await qdrant.createCollection(COLLECTION, {
    vectors: { size: dim, distance: "Cosine" },
  });
}

export interface GuidePayload {
  text: string;
  source_url: string;
  guide_name: string;
  section: string;
  topic: string;
}

export interface GuideHit {
  text: string;
  sourceUrl: string;
  guideName: string;
  section: string;
  topic: string;
  score: number;
}

/**
 * Nearest-neighbor search over official guide chunks. An optional topic filter
 * narrows retrieval to the issue at hand (e.g. security_deposit).
 */
export async function searchGuides(vector: number[], limit = 4, topic?: string): Promise<GuideHit[]> {
  const qdrant = getQdrant();
  const results = await qdrant.search(COLLECTION, {
    vector,
    limit,
    with_payload: true,
    filter: topic ? { must: [{ key: "topic", match: { value: topic } }] } : undefined,
  });
  return results.map((r) => {
    const payload = (r.payload ?? {}) as Partial<GuidePayload>;
    return {
      text: String(payload.text ?? ""),
      sourceUrl: String(payload.source_url ?? ""),
      guideName: String(payload.guide_name ?? ""),
      section: String(payload.section ?? ""),
      topic: String(payload.topic ?? ""),
      score: r.score ?? 0,
    };
  });
}
