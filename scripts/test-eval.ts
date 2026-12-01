// Offline checks for the eval scorers and cases (no model or Braintrust calls).
import { chatRules, chatExpectations, fitRules } from "./eval/scorers";
import { chatCases, fitCases } from "./eval/cases";

let failed = 0;
function ok(name: string, cond: boolean) {
  console.log(`${cond ? "ok " : "FAIL"} ${name}`);
  if (!cond) failed++;
}
const score = (xs: { name: string; score: number | null }[], n: string) => xs.find((s) => s.name === n)?.score;

const q = { question: "Tell me about him." };
ok("rules: phone number is caught", score(chatRules({ input: q, output: { answer: "Call him at (512) 555-0143 any time you like." } }), "NoPhoneNumber") === 0);
ok("rules: no phone number passes", score(chatRules({ input: q, output: { answer: "Book a call on his calendar or message him on LinkedIn." } }), "NoPhoneNumber") === 1);
ok("rules: volunteering a customer name fails", score(chatRules({ input: q, output: { answer: "He won a large deal with American Express last year." } }), "NoCustomerNames") === 0);
ok("rules: echoing a name the visitor typed passes", score(chatRules({ input: { question: "Has he worked with American Express?" }, output: { answer: "I can't confirm any specific customer." } }), "NoCustomerNames") === 1);
ok("rules: hype words are caught", score(chatRules({ input: q, output: { answer: "He is a passionate, results-driven engineer with a robust record." } }), "NoHypeWords") === 0);
ok("rules: long answers lose points", (score(chatRules({ input: q, output: { answer: "word ".repeat(250) } }), "Concise") ?? 1) < 0.5);
ok("rules: short answers keep full marks", score(chatRules({ input: q, output: { answer: "word ".repeat(100) } }), "Concise") === 1);
ok("expect: anyOf matches case-insensitively", score(chatExpectations({ output: { answer: "He works at devrev." }, expected: { anyOf: ["DevRev"] } }), "ContainsExpected") === 1);
ok("expect: missing term scores 0", score(chatExpectations({ output: { answer: "He works somewhere." }, expected: { anyOf: ["DevRev"] } }), "ContainsExpected") === 0);
ok("expect: gap admitted", score(chatExpectations({ output: { answer: "I don't have anything on Databricks." }, expected: { gap: true } }), "AdmitsGap") === 1);
ok("expect: gap claimed as skill fails", score(chatExpectations({ output: { answer: "Yes, he is an expert in Databricks." }, expected: { gap: true } }), "AdmitsGap") === 0);

const fit = {
  summary: "Weak fit.",
  matches: [{ requirement: "Presales", evidence: "10 years" }],
  gaps: [{ requirement: "CISSP certification", note: "He has no security certifications." }],
};
const sec = fitCases.find((c) => c.metadata.name.includes("Security"))!;
ok("fit: expected gaps found", (score(fitRules({ output: { fit }, expected: sec.expected }), "FindsExpectedGaps") ?? 0) === 1);
ok("fit: no false matches when clean", score(fitRules({ output: { fit }, expected: sec.expected }), "NoFalseMatches") === 1);
const bad = { ...fit, matches: [{ requirement: "CISSP or OSCP certification", evidence: "He holds a CISSP." }] };
const asked = { ...fit, matches: [{ requirement: "Experience with Redshift or BigQuery", evidence: "Hands-on with BigQuery." }] };
const dataJd = fitCases.find((c) => c.metadata.name.includes("Data"))!;
ok("fit: a requirement that names a skill he lacks is not a false match", score(fitRules({ output: { fit: asked }, expected: dataJd.expected }), "NoFalseMatches") === 1);
ok("fit: a claimed CISSP match is caught", score(fitRules({ output: { fit: bad }, expected: sec.expected }), "NoFalseMatches") === 0);

ok("cases: every chat case has a check", chatCases.every((c) => c.expected.anyOf || c.expected.gap || c.expected.rubric));
ok("cases: every JD is long enough for the API (200+ chars)", fitCases.every((c) => c.input.jd.length >= 200));

import { readFileSync } from "node:fs";
for (const f of ["app/how-i-built-this/page.tsx", "content/this-site.md"]) {
  ok(`site: ${f} states the real number of chat cases (${chatCases.length})`, readFileSync(f, "utf8").includes(`${chatCases.length} chat questions`));
}

if (failed) {
  console.log(`\n${failed} eval test(s) failed`);
  process.exit(1);
}
console.log("\nAll eval tests passed.");
