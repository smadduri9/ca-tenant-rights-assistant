import { initChatModel } from "langchain/chat_models/universal";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { consumeLlmBudget } from "@/lib/ratelimit";

/**
 * Model routing config. The provider/model is selected purely via the
 * MODEL_NAME env string (e.g. "openai/gpt-4o-mini" or
 * "anthropic/claude-3-5-sonnet-latest"), so swapping providers requires no
 * code change.
 */
const MODEL_NAME = process.env.MODEL_NAME || "openai/gpt-4o-mini";

/**
 * Returns true only when a provider key is configured. Everything in the graph
 * degrades to deterministic, extractive answers when this is false, so the
 * agent runs fully offline and the eval cases stay reproducible.
 */
export function hasLLM(): boolean {
  return Boolean(process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY);
}

/**
 * Privacy gate for sending free-text user messages to a third-party LLM during
 * classification. Disabled unless ENABLE_LLM_PARSING is exactly "true". When
 * disabled, classifyTurn() must use the deterministic keyword classifier only,
 * so raw user messages never leave the server.
 */
export function isLlmParsingEnabled(): boolean {
  return process.env.ENABLE_LLM_PARSING === "true";
}

let cachedModel: Promise<BaseChatModel> | null = null;

/**
 * Lazily initialize and cache the routed chat model. Callers should guard with
 * hasLLM() first; this throws if no key is configured.
 */
export async function getModel(): Promise<BaseChatModel> {
  if (!hasLLM()) {
    throw new Error("No LLM provider key configured (set OPENAI_API_KEY or ANTHROPIC_API_KEY).");
  }
  if (!(await consumeLlmBudget())) {
    throw new Error("LLM daily budget exhausted.");
  }
  if (!cachedModel) {
    cachedModel = initChatModel(MODEL_NAME, { temperature: 0 });
  }
  return cachedModel;
}
