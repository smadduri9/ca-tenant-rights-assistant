import { NextResponse } from "next/server";
import { embedBatch } from "@/lib/embeddings";
import { chunkIntoClauses } from "@/lib/legal/lease-chunk";
import { redact } from "@/lib/legal/redact";
import { deleteLease, storeLease } from "@/lib/legal/lease-store";
import { checkRateLimit, clientIdentifier } from "@/lib/ratelimit";

export const runtime = "nodejs";

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_PAGES = 40;

function maxBytes(): number {
  const v = Number(process.env.LEASE_MAX_BYTES);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEFAULT_MAX_BYTES;
}
function maxPages(): number {
  const v = Number(process.env.LEASE_MAX_PAGES);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEFAULT_MAX_PAGES;
}
function ocrEnabled(): boolean {
  return process.env.ENABLE_OCR === "true";
}

async function extractPdf(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  if (pdf.numPages > maxPages()) {
    throw new Error(`PDF has too many pages (max ${maxPages()}).`);
  }
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : text;
}

async function extractImage(bytes: Uint8Array): Promise<string> {
  if (!ocrEnabled()) {
    throw new Error("OCR is disabled. Enable ENABLE_OCR to upload scanned/image leases, or upload a text PDF.");
  }
  const { recognize } = await import("tesseract.js");
  const {
    data: { text },
  } = await recognize(Buffer.from(bytes), "eng");
  return text;
}

/**
 * POST /api/lease  (multipart: file + sessionId)
 * Extracts lease text, REDACTS PII, chunks into clauses, embeds them, and holds
 * them in an in-memory TTL store keyed by sessionId. The lease is NEVER written
 * to disk, the database, or Qdrant.
 */
export async function POST(request: Request) {
  const limit = await checkRateLimit(clientIdentifier(request.headers));
  if (limit.configError) {
    return NextResponse.json(
      { error: "Service temporarily unavailable: rate limiting is not configured." },
      { status: 503 },
    );
  }
  if (!limit.success) {
    return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected a multipart form upload." }, { status: 400 });
  }

  const sessionId = String(form.get("sessionId") ?? "").trim();
  if (!sessionId || sessionId.length > 200) {
    return NextResponse.json({ error: "A valid sessionId is required." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "A lease file is required." }, { status: 400 });
  }

  if (file.size > maxBytes()) {
    return NextResponse.json(
      { error: `File is too large (max ${Math.floor(maxBytes() / (1024 * 1024))} MB).` },
      { status: 413 },
    );
  }

  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  const isPdf = type.includes("pdf") || name.endsWith(".pdf");
  const isImage = type.startsWith("image/") || /\.(png|jpe?g|webp|tiff?)$/.test(name);
  const isText = type.startsWith("text/") || name.endsWith(".txt");

  if (!isPdf && !isImage && !isText) {
    return NextResponse.json(
      { error: "Unsupported file type. Upload a PDF, an image, or a .txt file." },
      { status: 415 },
    );
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let rawText: string;
    if (isPdf) rawText = await extractPdf(bytes);
    else if (isImage) rawText = await extractImage(bytes);
    else rawText = new TextDecoder().decode(bytes);

    const redacted = redact(rawText);
    const clauses = chunkIntoClauses(redacted);

    if (clauses.length === 0) {
      return NextResponse.json(
        { error: "Could not extract readable text from this file. If it is a scan, enable OCR or upload a text PDF." },
        { status: 422 },
      );
    }

    const vectors = await embedBatch(clauses);
    storeLease(
      sessionId,
      clauses.map((text, i) => ({ text, vector: vectors[i] })),
    );

    return NextResponse.json({
      ok: true,
      clauseCount: clauses.length,
      message:
        "Lease processed in memory and PII-redacted. It is held only for this session and is never stored. Ask about your deposit, repairs/habitability, or landlord entry to compare your lease against the law.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not process the lease.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}

/** DELETE /api/lease?sessionId=...  — let a user purge their lease immediately. */
export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const sessionId = (searchParams.get("sessionId") ?? "").trim();
  if (!sessionId) {
    return NextResponse.json({ error: "A valid sessionId is required." }, { status: 400 });
  }
  deleteLease(sessionId);
  return NextResponse.json({ ok: true });
}
