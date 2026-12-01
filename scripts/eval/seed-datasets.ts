// Uploads the eval cases to Braintrust as datasets, so they can be browsed,
// edited and reused in playgrounds:  npm run eval:seed
import { initDataset } from "braintrust";
import { chatCases, fitCases } from "./cases";

const project = process.env.BRAINTRUST_PROJECT ?? "My Project";

const chat = initDataset({ project, dataset: "chat-questions" });
for (const c of chatCases) chat.insert({ input: c.input, expected: c.expected, metadata: c.metadata });
const fit = initDataset({ project, dataset: "fit-check-jds" });
for (const c of fitCases) fit.insert({ input: c.input, expected: c.expected, metadata: c.metadata });

await chat.flush();
await fit.flush();
console.log(`Uploaded ${chatCases.length} chat questions and ${fitCases.length} job descriptions to "${project}".`);
