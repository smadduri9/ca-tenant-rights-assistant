import { Annotation } from "@langchain/langgraph";
import { z } from "zod";
import type { AuthorityResult } from "@/lib/legal/repository/types";
import type { Intent } from "@/lib/legal/issues";
import type { ToolTelemetry } from "@/lib/legal/tools/types";

/** API request schema for a single chat turn. */
export const ChatRequestSchema = z
  .object({
    sessionId: z.string().trim().min(1, "sessionId is required").max(200),
    message: z.string().trim().min(1, "message is required").max(4000),
  })
  .strict();

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** A grounded passage retrieved from the official guide corpus (RAG). */
export interface GuideCitation {
  text: string;
  sourceUrl: string;
  guideName: string;
  score: number;
}

/** A citation surfaced to the user. Every legal claim must map to one of these. */
export interface Citation {
  kind: "statute" | "guide" | "overlay";
  label: string;
  section?: string;
  sourceUrl: string;
}

/** A matched lease clause and the statute it is compared against. */
export interface LeaseMatch {
  clauseText: string;
  issueId: string;
  statuteSection: string;
  similarity: number;
}

/**
 * LangGraph state for the multi-turn tenant-rights agent. Compiled with a
 * checkpointer keyed by sessionId, so jurisdiction/issue context persists
 * across turns. Each node reads what it needs and returns a partial update.
 * `path` records the executed node order so tests can assert the routed flow.
 */
export const AgentState = Annotation.Root({
  sessionId: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  messages: Annotation<ChatTurn[]>({
    reducer: (prev, next) => prev.concat(next),
    default: () => [],
  }),
  userMessage: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  hasLease: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  jurisdiction: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "CA",
  }),
  currentIssue: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  intent: Annotation<Intent>({
    reducer: (_prev, next) => next,
    default: () => "general",
  }),
  authority: Annotation<AuthorityResult | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  guideContext: Annotation<GuideCitation[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  leaseContext: Annotation<LeaseMatch[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  citations: Annotation<Citation[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  answer: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  currentAsOf: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  path: Annotation<string[]>({
    reducer: (prev, next) => prev.concat(next),
    default: () => [],
  }),
  // Per-turn tool selection telemetry (replaced each turn, not accumulated).
  // classifyTurn resets it so emergency/scope turns that skip the router never
  // log a prior turn's tools.
  toolTelemetry: Annotation<ToolTelemetry[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
});

export type AgentStateType = typeof AgentState.State;
