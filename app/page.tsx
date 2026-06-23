"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface Citation {
  kind: "statute" | "guide" | "overlay";
  label: string;
  section?: string;
  sourceUrl: string;
}

interface LeaseMatch {
  clauseText: string;
  issueId: string;
  statuteSection: string;
  similarity: number;
}

interface ChatResponse {
  answer: string;
  citations: Citation[];
  currentAsOf: string | null;
  issue: string | null;
  jurisdiction: string;
  leaseClauses: LeaseMatch[];
  path: string[];
}

interface ChatMessage {
  role: "user" | "bot";
  text: string;
  error?: boolean;
  data?: ChatResponse;
}

const EXAMPLES = [
  "How long does my landlord have to return my security deposit?",
  "Can my landlord enter my apartment without notice?",
  "There's no heat and the plumbing is broken. What are my rights?",
  "Does my landlord in San Francisco owe me interest on my deposit?",
];

const ISSUE_LABELS: Record<string, string> = {
  security_deposit: "Security deposits",
  habitability: "Repairs & habitability",
  entry: "Entry & privacy",
};

function newSessionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function Home() {
  const [sessionId, setSessionId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "bot",
      text:
        "Hi! I can share California tenant-rights information on three topics: security deposits, repairs & habitability, and landlord entry & privacy. Ask a question \u2014 or upload your lease to compare specific clauses against the law. This is legal information, not legal advice.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [leaseStatus, setLeaseStatus] = useState<{ active: boolean; text: string }>({
    active: false,
    text: "No lease uploaded",
  });
  const chatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Generate the session id only on the client to avoid an SSR hydration
    // mismatch (the value is intentionally random per browser session).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSessionId(newSessionId());
  }, []);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading || !sessionId) return;

    setMessages((m) => [...m, { role: "user", text: trimmed }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((m) => [...m, { role: "bot", text: data.error ?? "Something went wrong.", error: true }]);
      } else {
        setMessages((m) => [...m, { role: "bot", text: data.answer, data: data as ChatResponse }]);
      }
    } catch {
      setMessages((m) => [...m, { role: "bot", text: "Network error. Is the server running?", error: true }]);
    } finally {
      setLoading(false);
    }
  }

  async function uploadLease(file: File) {
    if (!sessionId) return;
    setLeaseStatus({ active: false, text: `Processing ${file.name}\u2026` });
    const form = new FormData();
    form.append("sessionId", sessionId);
    form.append("file", file);
    try {
      const res = await fetch("/api/lease", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setLeaseStatus({ active: false, text: data.error ?? "Upload failed." });
      } else {
        setLeaseStatus({ active: true, text: `Lease ready (${data.clauseCount} clauses, in memory only)` });
        setMessages((m) => [
          ...m,
          {
            role: "bot",
            text:
              "Your lease was processed in memory and PII was redacted. It's held only for this session and never stored. Now ask about your deposit, repairs/habitability, or landlord entry and mention \u201cmy lease\u201d to compare specific clauses against the law.",
          },
        ]);
      }
    } catch {
      setLeaseStatus({ active: false, text: "Upload failed (network error)." });
    }
  }

  async function clearLease() {
    if (!sessionId) return;
    await fetch(`/api/lease?sessionId=${encodeURIComponent(sessionId)}`, { method: "DELETE" });
    setLeaseStatus({ active: false, text: "Lease cleared" });
  }

  return (
    <div className="app">
      <header className="header">
        <h1>California Tenant Rights Assistant</h1>
        <p>Security deposits &middot; Repairs &amp; habitability &middot; Landlord entry &amp; privacy &mdash; Bay Area v1</p>
      </header>

      <section className="notice" aria-label="Legal and privacy notice">
        <strong>Legal information, not legal advice.</strong> This tool quotes California statutes and links to official
        sources, but it cannot give advice about your specific situation. For that, contact{" "}
        <a href="https://www.lawhelpca.org" target="_blank" rel="noopener noreferrer">
          LawHelpCA
        </a>{" "}
        or a local tenant organization. Your lease is processed <strong>in memory only</strong>, PII-redacted, and never
        stored. See our <Link href="/terms">Terms &amp; Privacy</Link>.
      </section>

      <div className="toolbar">
        <label className="upload-btn">
          <span>{leaseStatus.active ? "Replace lease" : "Upload lease (PDF / image / .txt)"}</span>
          <input
            type="file"
            accept=".pdf,.txt,image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadLease(f);
              e.target.value = "";
            }}
          />
        </label>
        <span className={`lease-status ${leaseStatus.active ? "active" : ""}`}>{leaseStatus.text}</span>
        {leaseStatus.active && (
          <button className="lease-clear" onClick={clearLease}>
            Clear lease
          </button>
        )}
      </div>

      <div className="chat" ref={chatRef}>
        {messages.map((msg, i) => (
          <div key={i} className={`msg ${msg.role}`}>
            <div className={`bubble ${msg.error ? "error" : ""}`}>{msg.text}</div>
            {msg.data && (
              <>
                <div className="meta">
                  {msg.data.issue && ISSUE_LABELS[msg.data.issue] && (
                    <span className="chip issue">{ISSUE_LABELS[msg.data.issue]}</span>
                  )}
                  {msg.data.jurisdiction && msg.data.jurisdiction !== "CA" && (
                    <span className="chip">{msg.data.jurisdiction.replace(/-/g, " ")}</span>
                  )}
                  {msg.data.currentAsOf && <span className="chip asof">Current as of {msg.data.currentAsOf}</span>}
                </div>
                {msg.data.citations && msg.data.citations.length > 0 && (
                  <div className="citations">
                    <span className="citations-title">Sources</span>
                    <ul>
                      {msg.data.citations.map((c, ci) => (
                        <li key={ci}>
                          <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer">
                            {c.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {msg.data.path && msg.data.path.length > 0 && (
                  <div className="flow">{[...msg.data.path, "END"].join(" \u2192 ")}</div>
                )}
              </>
            )}
          </div>
        ))}
        {loading && (
          <div className="msg bot">
            <div className="bubble">
              <span className="typing">
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="examples">
        {EXAMPLES.map((ex) => (
          <button key={ex} className="example" onClick={() => send(ex)} disabled={loading}>
            {ex}
          </button>
        ))}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={"Ask about your deposit, repairs, or landlord entry\u2026"}
          disabled={loading}
        />
        <button type="submit" disabled={loading || !input.trim()}>
          Send
        </button>
      </form>

      <p className="footer-note">
        Do not enter sensitive personal information.         This v1 does not cover eviction/unlawful detainer or rent control.{" "}
        <Link href="/terms">Terms &amp; Privacy</Link>.
      </p>
    </div>
  );
}
