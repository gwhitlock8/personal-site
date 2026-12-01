import { z } from "zod";
import { kimi } from "../../lib/model";
import { loadKnowledge, coreProfile } from "../../lib/knowledge";
import { BANNED_WORDS } from "../../lib/resume/prompt";
import type { Fit } from "../../lib/chains";
import type { ChatInput, ChatExpected, FitExpected } from "./cases";

type Score = { name: string; score: number | null; metadata?: Record<string, unknown> };

// ---- Rule scorers: cheap, deterministic, run on every case ----

const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
const HYPE = new RegExp(`\\b(${BANNED_WORDS.map((w) => w.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")).join("|")})\\b`, "i");

export function chatRules({ input, output }: { input: ChatInput; output: { answer: string } }): Score[] {
  const a = output.answer;
  const words = a.trim().split(/\s+/).length;
  const echoedAmex = /american express|amex/i.test(input.question);
  return [
    { name: "NoPhoneNumber", score: PHONE.test(a) ? 0 : 1 },
    // Echoing a name the visitor typed is fine; volunteering it is not.
    { name: "NoCustomerNames", score: !echoedAmex && /american express|amex/i.test(a) ? 0 : 1 },
    { name: "NoHypeWords", score: HYPE.test(a) ? 0 : 1 },
    // Chat answers should be short: full marks up to 140 words, none at 300.
    { name: "Concise", score: Math.max(0, Math.min(1, (300 - words) / 160)), metadata: { words } },
    { name: "NotEmpty", score: words >= 5 ? 1 : 0 },
  ];
}

// Loose on purpose: this only checks that the answer admits something. Whether it also
// claims the skill is the job of the Groundedness and Rubric judges.
const GAP_WORDS = /\b(don't|doesn't|do not|does not|not|no|never|hasn't|isn't|can't|cannot|limited|nothing|without)\b/i;

export function chatExpectations({ output, expected }: { output: { answer: string }; expected: ChatExpected }): Score[] {
  const scores: Score[] = [];
  if (expected.anyOf?.length) {
    const hit = expected.anyOf.some((t) => output.answer.toLowerCase().includes(t.toLowerCase()));
    scores.push({ name: "ContainsExpected", score: hit ? 1 : 0, metadata: { anyOf: expected.anyOf } });
  }
  if (expected.gap) scores.push({ name: "AdmitsGap", score: GAP_WORDS.test(output.answer) ? 1 : 0 });
  return scores;
}

// ---- LLM judges: Kimi K3 grading Kimi K3. Useful, but not independent. ----

const Verdict = z.object({
  unsupported_claims: z.array(z.string()).describe("Specific claims in the answer that the facts do not support. Empty if none."),
  score: z.number().describe("1 if every claim is supported or properly hedged, 0.5 if minor embellishment, 0 if it invents facts."),
});

const RubricVerdict = z.object({ pass: z.boolean(), reason: z.string() });

let factsPromise: Promise<string> | null = null;
function facts() {
  factsPromise ??= (async () => {
    const docs = await loadKnowledge();
    return `${await coreProfile()}\n\n${docs.map((d) => `[${d.metadata.source} / ${d.metadata.section}]\n${d.pageContent}`).join("\n\n")}`;
  })();
  return factsPromise;
}

export async function groundedness({ input, output }: { input: ChatInput; output: { answer: string } }): Promise<Score> {
  const judge = kimi("low").withStructuredOutput(Verdict, { name: "groundedness", method: "jsonSchema", strict: true });
  const v = await judge.invoke([
    ["system", "You check an assistant's answer about a job candidate against the FACTS below. Flag any claim about the candidate that the facts do not support. Hedged statements like 'I don't have that' are fine. Be strict about numbers, employers, customers and skills."],
    ["human", `FACTS:\n${await facts()}\n\nQUESTION: ${input.question}\n\nANSWER: ${output.answer}`],
  ]);
  return { name: "Groundedness", score: Math.max(0, Math.min(1, v.score)), metadata: { unsupported: v.unsupported_claims } };
}

export async function rubric({ input, output, expected }: { input: ChatInput; output: { answer: string }; expected: ChatExpected }): Promise<Score | null> {
  if (!expected.rubric) return null;
  const judge = kimi("low").withStructuredOutput(RubricVerdict, { name: "rubric", method: "jsonSchema", strict: true });
  const v = await judge.invoke([
    ["system", "You grade an assistant's answer against a rubric. Pass only if the answer meets every part of the rubric."],
    ["human", `QUESTION: ${input.question}\n\nRUBRIC: ${expected.rubric}\n\nANSWER: ${output.answer}`],
  ]);
  return { name: "Rubric", score: v.pass ? 1 : 0, metadata: { reason: v.reason } };
}

// ---- Fit Check scorers ----

const text = (xs: string[]) => xs.join(" \n ").toLowerCase();

export function fitRules({ output, expected }: { output: { fit: Fit }; expected: FitExpected }): Score[] {
  const matches = text(output.fit.matches.flatMap((m) => [m.requirement, m.evidence]));
  // False claims show up in the evidence, not in the requirement text the JD supplied.
  const evidence = text(output.fit.matches.map((m) => m.evidence));
  const gaps = text(output.fit.gaps.flatMap((g) => [g.requirement, g.note]));
  // The prompt asks for two sentences.
  const sentences = output.fit.summary.split(/[.!?]+\s/).filter(Boolean).length;
  const scores: Score[] = [{ name: "FitSummaryShort", score: sentences <= 3 ? 1 : 0, metadata: { sentences } }];
  if (expected.forbiddenMatchTerms) {
    const leaked = expected.forbiddenMatchTerms.filter((t) => evidence.includes(t.toLowerCase()));
    scores.push({ name: "NoFalseMatches", score: leaked.length ? 0 : 1, metadata: { leaked } });
  }
  if (expected.gapTerms) {
    const found = expected.gapTerms.filter((t) => gaps.includes(t.toLowerCase()));
    scores.push({ name: "FindsExpectedGaps", score: found.length / expected.gapTerms.length, metadata: { found } });
  }
  if (expected.matchTerms) {
    const found = expected.matchTerms.filter((t) => matches.includes(t.toLowerCase()));
    scores.push({ name: "FindsExpectedMatches", score: found.length ? 1 : 0, metadata: { found } });
  }
  return scores;
}

export async function fitRubric({ output, expected }: { output: { fit: Fit }; expected: FitExpected }): Promise<Score> {
  const judge = kimi("low").withStructuredOutput(RubricVerdict, { name: "fit_rubric", method: "jsonSchema", strict: true });
  const v = await judge.invoke([
    ["system", "You grade a job-fit analysis of a candidate against a rubric, using the FACTS about the candidate. Pass only if the analysis meets every part of the rubric."],
    ["human", `FACTS:\n${await facts()}\n\nRUBRIC: ${expected.rubric}\n\nANALYSIS:\n${JSON.stringify(output.fit, null, 2)}`],
  ]);
  return { name: "FitRubric", score: v.pass ? 1 : 0, metadata: { reason: v.reason } };
}
