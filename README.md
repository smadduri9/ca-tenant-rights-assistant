# California Tenant Rights Assistant (Bay Area v1)

A free, multi-turn chatbot that helps California tenants understand their rights on **security deposits**, **repairs & habitability**, and **landlord entry & privacy** — and lets them upload a lease to compare specific clauses against the law.

> **Legal information, not legal advice.** Statutes are authoritative and quoted; the LLM only rephrases grounded facts, and **every legal claim carries a citation**. The app runs fully offline by default.

## Why it's trustworthy

- **Authoritative facts only from data, never the model.** What the law says comes from a relational/JSON store of verbatim California Civil Code text plus curated `key_parameters` (e.g. 21-day deposit return, 24-hour entry notice). Vectors and the LLM never decide the law.
- **Citation gate.** Every answer must include the disclaimer and the cited statute, and must not contradict a key number — otherwise it is replaced by the deterministic template.
- **Currency.** Each statute carries `effective_date` / `last_verified`, and every answer is stamped "current as of …".
- **UPL firewall.** Disclaimers, a Terms & Privacy page, advice-refusal framing, emergency routing, and legal-aid links.
- **Privacy.** Uploaded leases are processed **in memory only**, PII-redacted before any LLM call, and **never written to disk, DB, or Qdrant** (short TTL; user can purge immediately).
- **Accuracy eval in CI.** A fixed question → expected-statute dataset gates the build.

## Architecture

```
user (+ optional lease) -> /api/chat (sessionId)
  -> rate limit + Zod validation
  -> LangGraph (MemorySaver checkpointer keyed by sessionId)
       classifyTurn -> safetyGate
         emergency     -> emergencyResources (resources only)
         out_of_scope  -> scopeRefusal (legal-aid routing)
         in_scope      -> lookupAuthority (deterministic statute + key params + city overlay + contact)
                       -> retrieveGuide (optional RAG over official guides)
                       -> [analyzeLease: in-memory clause-vs-statute]
                       -> synthesize (extractive; LLM rephrases grounded facts only)
                       -> citationGate (drop/replace unsupported claims)
  -> observability log (no PII) -> answer + citations + "current as of"
```

Two retrieval layers are kept strictly separate from the authoritative statute store:

- **Guides** (RAG, persistent in Qdrant): official CA Courts / HCD self-help guides for plain-language grounding.
- **Lease** (ephemeral, in-memory only): uploaded lease clauses, PII-redacted, TTL'd, never persisted.

## Quick start (offline, no services)

```bash
npm install
npm run dev        # http://localhost:3000
```

No keys required. Classification and answers are deterministic and built from the bundled statute data.

```bash
npm run typecheck && npm run lint && npm test && npm run eval
```

## Optional real-data mode

```bash
cp .env.example .env.local      # then fill in values
npm run db:up                   # Postgres + Qdrant via Docker
npm run db:generate             # generate the SQL migration from the schema
npm run db:migrate              # apply it
npm run db:seed                 # seed statutes/issues/jurisdictions/overlays/contacts
npm run ingest:statutes         # (optional) refresh verbatim statute text from leginfo
npm run ingest:guides           # (optional) embed official guides into Qdrant for RAG
```

Enable the LLM (rephrasing only) by setting `OPENAI_API_KEY` (or `ANTHROPIC_API_KEY`) and `MODEL_NAME`. Enable RAG with `ENABLE_RAG=true` and a `QDRANT_URL`. Enable OCR for scanned leases with `ENABLE_OCR=true`.

## Data model (Postgres via Drizzle)

`statutes`, `issues`, `jurisdictions`, `city_overlays`, `agency_contacts` — see `lib/db/schema.ts`. The bundled JSON in `data/` is the offline source of truth and the seed for Postgres.

## Scope

Covered: security deposits, repairs & habitability, landlord entry & privacy.
Out of scope (v1): eviction/unlawful detainer, rent control/just-cause, user accounts, non-California jurisdictions.

## Currency / maintenance

Statute text and `last_verified` dates should be reviewed at least annually and after each legislative session (Jan 1 / Jul 1 effective dates). Re-run `npm run ingest:statutes` to refresh from leginfo, then update `data/statutes.json` for offline mode.
