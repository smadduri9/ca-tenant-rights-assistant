import { z } from "zod";
import { defineTool } from "@/lib/legal/tools/types";
import { buildQuery, isRagEnabled, searchCandidates, type GuideRetrievalInput } from "@/lib/legal/rag";

/**
 * guide_retrieval tool: RAG over official self-help guides. Additive grounding
 * only -- it never decides what the law says. Selected whenever RAG is enabled;
 * the Qdrant client + embedding model load lazily inside the impl, so a
 * RAG-disabled turn imports neither.
 */
const InputSchema = z.object({
  query: z.string().min(1),
  topic: z.string().optional(),
  limit: z.number().int().positive(),
});

const OutputSchema = z.array(
  z.object({
    text: z.string(),
    sourceUrl: z.string(),
    guideName: z.string(),
    score: z.number(),
  }),
);

export const guideRetrievalTool = defineTool<GuideRetrievalInput, z.infer<typeof OutputSchema>>({
  name: "guide_retrieval",
  description: "Retrieve plain-language grounding passages from official self-help guides (RAG).",
  pathLabel: "retrieveGuide",
  appliesTo: () => isRagEnabled(),
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  selectInput: (state) => ({
    query: buildQuery(state),
    topic: state.authority?.issue.topic,
    limit: searchCandidates(),
  }),
  merge: (output) => ({ guideContext: output }),
  load: async () => {
    const { retrieveGuides } = await import("@/lib/legal/rag");
    return { run: retrieveGuides };
  },
});
