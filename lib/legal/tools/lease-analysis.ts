import { z } from "zod";
import { defineTool } from "@/lib/legal/tools/types";
import { primaryStatute } from "@/lib/legal/nodes";
import { hasLease } from "@/lib/legal/lease-store";
import type { LeaseAnalysisInput } from "@/lib/legal/tools/lease-analysis.impl";

/**
 * lease_analysis tool: compare an uploaded lease against the issue's governing
 * statute. Selected only when the user is asking about their lease and one is
 * held in memory; the embedding model loads lazily inside the impl.
 */
const InputSchema = z.object({
  sessionId: z.string().min(1),
  query: z.string().min(1),
  issueId: z.string().min(1),
  statuteSection: z.string().min(1),
});

const OutputSchema = z.array(
  z.object({
    clauseText: z.string(),
    issueId: z.string(),
    statuteSection: z.string(),
    similarity: z.number(),
  }),
);

export const leaseAnalysisTool = defineTool<LeaseAnalysisInput, z.infer<typeof OutputSchema>>({
  name: "lease_analysis",
  description: "Surface uploaded-lease clauses most related to the issue's governing statute.",
  pathLabel: "analyzeLease",
  appliesTo: (state) =>
    state.intent === "about_lease" && Boolean(state.authority) && hasLease(state.sessionId),
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  selectInput: (state) => {
    const primary = primaryStatute(state);
    return {
      sessionId: state.sessionId,
      query: `${state.authority!.issue.label} ${primary.title} ${primary.fullText.slice(0, 300)}`,
      issueId: state.authority!.issue.id,
      statuteSection: primary.section,
    };
  },
  merge: (output) => ({ leaseContext: output }),
  load: async () => {
    const { analyzeLeaseClauses } = await import("@/lib/legal/tools/lease-analysis.impl");
    return { run: analyzeLeaseClauses };
  },
});
