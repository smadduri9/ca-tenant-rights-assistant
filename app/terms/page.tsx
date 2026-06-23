import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms & Privacy \u2014 California Tenant Rights Assistant",
  description: "Terms of use and privacy statement. Legal information, not legal advice. We do not store your lease.",
};

export default function TermsPage() {
  return (
    <main className="page">
      <p className="muted">
        <Link href="/">&larr; Back to the assistant</Link>
      </p>
      <h1>Terms of Use &amp; Privacy</h1>

      <h2>Legal information, not legal advice</h2>
      <p>
        This tool provides general legal <strong>information</strong> about California residential tenant rights and
        quotes from the California Civil Code. It is <strong>not legal advice</strong>, it does not create an
        attorney&ndash;client relationship, and it cannot account for the specific facts of your situation. Laws change
        and local rules vary. Always verify the current law at{" "}
        <a href="https://leginfo.legislature.ca.gov" target="_blank" rel="noopener noreferrer">
          leginfo.legislature.ca.gov
        </a>{" "}
        and consult a lawyer or local legal aid before acting.
      </p>

      <h2>Get real help</h2>
      <p>
        For advice about your specific situation, contact{" "}
        <a href="https://www.lawhelpca.org" target="_blank" rel="noopener noreferrer">
          LawHelpCA
        </a>
        , your local tenant union or legal aid office, or your city/county code enforcement department. In an emergency,
        call 911. The National Domestic Violence Hotline is 1-800-799-7233.
      </p>

      <h2>Scope</h2>
      <p>
        This version covers three topics: security deposits, repairs &amp; habitability, and landlord entry &amp;
        privacy. It does <strong>not</strong> cover eviction/unlawful detainer, rent control/just-cause, or
        jurisdictions outside California.
      </p>

      <h2>We do not store your lease</h2>
      <p>
        If you upload a lease, it is processed <strong>in memory only</strong> to extract text and compare clauses to the
        law. Before any text is analyzed, we redact personally identifying information (names, addresses, emails, phone
        numbers, and similar). The lease is held in a temporary, in-memory session store with a short time-to-live and is{" "}
        <strong>never written to disk, a database, or a vector store</strong>. It is discarded automatically when the
        session expires, and you can clear it immediately with the &ldquo;Clear lease&rdquo; button.
      </p>

      <h2>What we may process</h2>
      <p>
        By default the assistant runs deterministically and offline: classification and answers are built from quoted
        statutes and curated data, and your messages are not sent to any third party. If the operator enables an
        optional LLM provider, redacted, non-identifying text may be sent to that provider solely to rephrase grounded
        information; the underlying legal facts and citations are always generated deterministically.
      </p>

      <h2>Abuse prevention</h2>
      <p>
        We apply rate limiting to protect the service. Do not submit unlawful content or attempt to overload the
        service.
      </p>

      <h2>No warranty</h2>
      <p className="muted">
        The service is provided &ldquo;as is,&rdquo; without warranties of any kind. To the maximum extent permitted by
        law, the operators are not liable for any decision made in reliance on this tool.
      </p>
    </main>
  );
}
