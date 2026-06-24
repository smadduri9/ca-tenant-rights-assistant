import { NextResponse } from "next/server";
import { runChat } from "@/lib/legal/graph";
import { ChatRequestSchema } from "@/lib/legal/state";
import { hasLease } from "@/lib/legal/lease-store";
import { checkRateLimit, clientIdentifier } from "@/lib/ratelimit";
import { logTurn } from "@/lib/observability";

export const runtime = "nodejs";

const MAX_REQUEST_BYTES = 16 * 1024;

function validationError(issues: { path: (string | number)[]; message: string }[]) {
  return NextResponse.json(
    {
      error: "Invalid request body.",
      issues: issues.map((issue) => ({ field: issue.path.join(".") || "body", message: issue.message })),
    },
    { status: 400 },
  );
}

/**
 * POST /api/chat
 * Body: { sessionId, message }. Multi-turn memory is keyed by sessionId.
 */
export async function POST(request: Request) {
  const limit = await checkRateLimit(clientIdentifier(request.headers));
  if (limit.configError) {
    const errorId = crypto.randomUUID();
    console.error("Rate limiting misconfigured in production: Upstash env vars missing", { errorId });
    return NextResponse.json(
      { error: "Service temporarily unavailable: rate limiting is not configured.", errorId },
      { status: 503 },
    );
  }
  if (!limit.success) {
    const retryAfterSeconds = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSeconds),
          "X-RateLimit-Limit": String(limit.limit),
          "X-RateLimit-Remaining": String(limit.remaining),
        },
      },
    );
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Could not read request body." }, { status: 400 });
  }

  if (new TextEncoder().encode(rawBody).length > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error.issues);
  }

  const startedAt = Date.now();
  try {
    const { sessionId, message } = parsed.data;
    const result = await runChat({ sessionId, message, hasLease: hasLease(sessionId) });

    logTurn({
      sessionId,
      issue: result.issue,
      jurisdiction: result.jurisdiction,
      retrievedStatutes: result.citations.filter((c) => c.kind === "statute").map((c) => c.section ?? c.label),
      citationCount: result.citations.length,
      ragScore: null,
      leaseClauseCount: result.leaseClauses.length,
      tools: result.tools.map((t) => ({ name: t.name, loadMs: t.loadMs, execMs: t.execMs, status: t.status })),
      path: result.path,
      latencyMs: Date.now() - startedAt,
    });

    return NextResponse.json({
      answer: result.answer,
      citations: result.citations,
      currentAsOf: result.currentAsOf,
      issue: result.issue,
      jurisdiction: result.jurisdiction,
      leaseClauses: result.leaseClauses,
      path: result.path,
    });
  } catch (err) {
    const errorId = crypto.randomUUID();
    console.error("Chat failed", { errorId, err });
    return NextResponse.json({ error: "Something went wrong. Please try again later.", errorId }, { status: 500 });
  }
}
