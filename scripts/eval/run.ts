// Offline evals for the public assistant and the Fit Check, logged to Braintrust.
//   npm run eval            both suites
//   npm run eval -- chat    chat only
//   npm run eval -- fit     fit check only
// Needs MOONSHOT_API_KEY (.env.local) and BRAINTRUST_API_KEY (.env.braintrust).
// Calls the real model, so a full run costs a few cents and takes a few minutes.
// EVAL_CONCURRENCY=1 runs one case at a time (use it if Moonshot rate-limits you).

import { Eval } from "braintrust";

// The summary only shows averages. List every case that lost points, with the answer,
// so a run can be read from the terminal.
function listMisses(label: string, results: { input: unknown; output: unknown; scores: Record<string, number | null>; error?: unknown }[]) {
  const misses = results.filter((r) => Object.values(r.scores).some((s) => s !== null && s < 1) || r.error);
  console.log(`\n${label}: ${misses.length} of ${results.length} cases lost points`);
  for (const r of misses) {
    const lost = Object.entries(r.scores).filter(([, s]) => s !== null && s < 1).map(([k, s]) => `${k}=${s}`).join(", ");
    console.log(`\n- ${JSON.stringify(r.input).slice(0, 160)}\n  lost: ${lost || "error"}${r.error ? ` (${String(r.error).slice(0, 200)})` : ""}\n  output: ${JSON.stringify(r.output).slice(0, 600)}`);
  }
}
import { runChat, runFit } from "../../lib/chains";
import { chatCases, fitCases, type ChatInput, type FitInput } from "./cases";
import { chatRules, chatExpectations, groundedness, rubric, fitRules, fitRubric } from "./scorers";

const project = process.env.BRAINTRUST_PROJECT ?? "My Project";
const which = process.argv[2] ?? "all";
const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
const effort = process.env.KIMI_REASONING_EFFORT ?? "low";
const metadata = { model: process.env.KIMI_MODEL ?? "kimi-k3", reasoning_effort: effort };

if (which === "all" || which === "chat") {
  const res = await Eval(project, {
    experimentName: `chat ${stamp} (${effort})`,
    metadata,
    maxConcurrency: Number(process.env.EVAL_CONCURRENCY ?? 3),
    data: () => chatCases,
    task: async (input: ChatInput) => {
      // "span" nests the LLM calls under this case in the experiment view.
      const { stream, sources } = await runChat({ history: [], question: input.question, persona: input.persona, trace: "span" });
      let answer = "";
      for await (const chunk of stream) answer += chunk;
      return { answer, sources: sources.map((s) => `${s.source}/${s.section}`) };
    },
    scores: [chatRules, chatExpectations, groundedness, rubric] as never,
  });
  listMisses("chat", res.results as never);
}

if (which === "all" || which === "fit") {
  const res = await Eval(project, {
    experimentName: `fit-check ${stamp} (${effort})`,
    metadata,
    maxConcurrency: Number(process.env.EVAL_CONCURRENCY ?? 2),
    data: () => fitCases,
    task: async (input: FitInput) => runFit(input.jd, undefined, { trace: "span" }),
    scores: [fitRules, fitRubric] as never,
  });
  listMisses("fit-check", res.results as never);
}
