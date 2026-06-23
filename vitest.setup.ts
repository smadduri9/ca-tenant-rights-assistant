import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Keep the unit suite deterministic and offline regardless of the developer's
// shell env: no third-party LLM calls and no RAG. DATABASE_URL / QDRANT_URL are
// deliberately left untouched so the gated Postgres integration test still runs.
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
process.env.ENABLE_LLM_PARSING = "false";
process.env.ENABLE_RAG = "false";

Object.defineProperty(HTMLElement.prototype, "scrollTo", {
  configurable: true,
  value: vi.fn(),
});
