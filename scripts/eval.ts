/**
 * Accuracy eval harness (the credibility centerpiece). For each fixed case in
 * data/eval-set.json it runs the agent and asserts: the issue is classified
 * correctly, the expected statute(s) are cited, any expected jurisdiction /
 * overlay resolves, and the expected key parameter is correct. Prints a pass
 * rate and exits non-zero below the threshold so CI fails on regressions.
 *
 *   npm run eval
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { runChat } from "@/lib/legal/graph";
import { getRepository } from "@/lib/legal/repository";

interface EvalCase {
  id: string;
  message: string;
  expectedIssue: string;
  expectedStatutes: string[];
  expectedJurisdiction?: string;
  expectedOverlay?: string;
  expectedKeyParam?: { name: string; value: number | string };
}

async function loadCases(): Promise<{ cases: EvalCase[]; threshold: number }> {
  const file = path.resolve("./data/eval-set.json");
  const parsed = JSON.parse(await readFile(file, "utf8")) as {
    _meta?: { passThreshold?: number };
    cases?: EvalCase[];
  };
  return { cases: parsed.cases ?? [], threshold: parsed._meta?.passThreshold ?? 0.9 };
}

async function main() {
  const { cases, threshold } = await loadCases();
  if (cases.length === 0) throw new Error("No cases in data/eval-set.json.");

  let passed = 0;
  for (const c of cases) {
    const result = await runChat({ sessionId: `eval-${c.id}`, message: c.message });

    const issueOk = result.issue === c.expectedIssue;
    const citedSections = new Set(
      result.citations.filter((cit) => cit.kind === "statute").map((cit) => cit.section ?? ""),
    );
    const statutesOk = c.expectedStatutes.every((s) => citedSections.has(s));
    const jurisdictionOk = !c.expectedJurisdiction || result.jurisdiction === c.expectedJurisdiction;
    const overlayOk = !c.expectedOverlay || result.citations.some((cit) => cit.kind === "overlay");

    let keyParamOk = true;
    if (c.expectedKeyParam) {
      const authority = await getRepository().lookup(c.expectedIssue, result.jurisdiction);
      keyParamOk = Number(authority?.keyParameters[c.expectedKeyParam.name]) === Number(c.expectedKeyParam.value);
    }

    const ok = issueOk && statutesOk && jurisdictionOk && overlayOk && keyParamOk;
    if (ok) passed += 1;

    console.log(`\n=== ${c.id} ===`);
    console.log(`Q: ${c.message}`);
    console.log(`  issue:        ${result.issue ?? "(none)"}  ${issueOk ? "[PASS]" : `[FAIL] expected ${c.expectedIssue}`}`);
    console.log(`  statutes:     ${[...citedSections].join(", ") || "(none)"}  ${statutesOk ? "[PASS]" : `[FAIL] expected ${c.expectedStatutes.join(", ")}`}`);
    if (c.expectedJurisdiction) console.log(`  jurisdiction: ${result.jurisdiction}  ${jurisdictionOk ? "[PASS]" : `[FAIL] expected ${c.expectedJurisdiction}`}`);
    if (c.expectedOverlay) console.log(`  overlay:      ${overlayOk ? "[PASS]" : "[FAIL] expected a city overlay citation"}`);
    if (c.expectedKeyParam) console.log(`  keyParam:     ${c.expectedKeyParam.name}=${c.expectedKeyParam.value}  ${keyParamOk ? "[PASS]" : "[FAIL]"}`);
  }

  const rate = passed / cases.length;
  console.log(`\n--------------------------------`);
  console.log(`Eval: ${passed}/${cases.length} passed (${(rate * 100).toFixed(1)}%), threshold ${(threshold * 100).toFixed(0)}%`);
  if (rate < threshold) {
    console.error("Eval below threshold.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
