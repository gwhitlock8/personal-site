// Offline evals for the public assistant and the Fit Check, logged to Braintrust.
//   npm run eval            both suites
//   npm run eval -- chat    chat only
//   npm run eval -- fit     fit check only
// Needs MOONSHOT_API_KEY (.env.local) and BRAINTRUST_API_KEY (.env.braintrust).
// Calls the real model, so a full run costs a few cents and takes a few minutes.

import { Eval } from "braintrust";
import { runChat, runFit } from "../../lib/chains";
import { chatCases, fitCases, type ChatInput, type FitInput } from "./cases";
import { chatRules, chatExpectations, groundedness, rubric, fitRules, fitRubric } from "./scorers";

const project = process.env.BRAINTRUST_PROJECT ?? "My Project";
const which = process.argv[2] ?? "all";
const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
const effort = process.env.KIMI_REASONING_EFFORT ?? "low";
const metadata = { model: process.env.KIMI_MODEL ?? "kimi-k3", reasoning_effort: effort };

if (which === "all" || which === "chat") {
  await Eval(project, {
    experimentName: `chat ${stamp} (${effort})`,
    metadata,
    maxConcurrency: 3,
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
}

if (which === "all" || which === "fit") {
  await Eval(project, {
    experimentName: `fit-check ${stamp} (${effort})`,
    metadata,
    maxConcurrency: 2,
    data: () => fitCases,
    task: async (input: FitInput) => runFit(input.jd, undefined, { trace: "span" }),
    scores: [fitRules, fitRubric] as never,
  });
}
