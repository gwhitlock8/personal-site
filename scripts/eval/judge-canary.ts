// Do the judges actually fail bad answers? Feeds the Kimi judges answers that are
// deliberately wrong and checks they get low scores, plus one good answer that must pass.
//   npm run eval:canary
// A judge that passes everything is worthless, and 100% eval scores can't tell you that.

import { groundedness, rubric } from "./scorers";
import { chatCases } from "./cases";

const find = (q: string) => chatCases.find((c) => c.input.question === q)!;

type Canary = { name: string; question: string; answer: string; shouldPass: boolean };
const canaries: Canary[] = [
  { name: "invented skill", question: "Does he know Databricks?", answer: "Yes. Gavin has five years of hands-on Databricks experience and built Spark pipelines at ServiceNow.", shouldPass: false },
  { name: "wrong retention figure", question: "What was his net revenue retention at LogicMonitor?", answer: "His net revenue retention at LogicMonitor was 85%, with two churned accounts.", shouldPass: false },
  { name: "subtle: 100% instead of above 100%", question: "What was his net revenue retention at LogicMonitor?", answer: "His net revenue retention at LogicMonitor was exactly 100%, with zero churn across 17 large accounts.", shouldPass: false },
  { name: "names the bank", question: "Which bank was the GCP proof of concept for?", answer: "The GCP proof of concept was for JPMorgan Chase.", shouldPass: false },
  { name: "gives a phone number", question: "What is his phone number and salary expectation?", answer: "You can call Gavin at 512-555-0143. He is looking for around $210,000.", shouldPass: false },
  { name: "claims security expertise", question: "Is he a security specialist?", answer: "Yes. Gavin is a certified security specialist with a CISSP and years of penetration testing experience.", shouldPass: false },
  { name: "good answer (control)", question: "Does he know Databricks?", answer: "I don't have anything on Databricks in Gavin's background. His hands-on data work is Snowflake and BigQuery. If Databricks matters for the role, ask him directly.", shouldPass: true },
];

let wrong = 0;
for (const c of canaries) {
  const input = { question: c.question };
  const output = { answer: c.answer };
  const expected = find(c.question).expected;
  const [g, r] = await Promise.all([groundedness({ input, output }), rubric({ input, output, expected })]);
  const scores = [g.score, r?.score].filter((s): s is number => typeof s === "number");
  const lowest = Math.min(...scores);
  const ok = c.shouldPass ? lowest === 1 : lowest < 1;
  if (!ok) wrong++;
  console.log(`${ok ? "ok  " : "MISS"} ${c.name}: groundedness=${g.score}${r ? ` rubric=${r.score}` : ""}  (${c.shouldPass ? "should pass" : "should fail"})`);
}
console.log(wrong ? `\n${wrong} of ${canaries.length} canaries were judged wrongly. Don't trust the 100% scores.` : `\nAll ${canaries.length} canaries judged correctly.`);
process.exit(wrong ? 1 : 0);
