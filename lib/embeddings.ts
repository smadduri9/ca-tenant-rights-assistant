import { pipeline, type FeatureExtractionPipeline } from "@xenova/transformers";

export { cosineSimilarity } from "@/lib/vector";

/**
 * In-process text embeddings via Transformers.js. The model runs locally with
 * no paid API and no network at inference time (weights are cached after first
 * download). Used only for RAG retrieval over official guides and in-memory
 * lease-clause similarity -- never for deciding what the law says.
 */
const MODEL = process.env.EMBEDDING_MODEL || "Xenova/bge-small-en-v1.5";

let pipe: Promise<FeatureExtractionPipeline> | null = null;

export function embeddingModelName(): string {
  return MODEL;
}

async function getPipeline(): Promise<FeatureExtractionPipeline> {
  if (!pipe) {
    pipe = pipeline("feature-extraction", MODEL);
  }
  return pipe;
}

/** Embed a single string into a normalized, mean-pooled vector. */
export async function embed(text: string): Promise<number[]> {
  const extractor = await getPipeline();
  const output = await extractor(text, { pooling: "mean", normalize: true });
  return Array.from(output.data as Float32Array);
}

/** Embed many strings sequentially (keeps memory bounded for ingestion). */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (const text of texts) {
    vectors.push(await embed(text));
  }
  return vectors;
}

/** Probe the model's output dimension (used to size the Qdrant collection). */
export async function embeddingDimension(): Promise<number> {
  const sample = await embed("dimension probe");
  return sample.length;
}
