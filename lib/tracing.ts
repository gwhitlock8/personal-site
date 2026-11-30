import { BraintrustLangChainCallbackHandler, flush, initLogger } from "braintrust";

// Braintrust tracing for the public chat and Fit Check chains.
//
// Off unless BRAINTRUST_API_KEY is set, so local dev, tests and the admin
// tools never send anything. Pass `callbacks` to a chain's invoke/stream call,
// and await `flush()` once the response is finished: on Vercel the function can
// freeze right after responding, before the trace has been sent.

let logger: ReturnType<typeof initLogger> | null = null;

function getLogger() {
  if (!process.env.BRAINTRUST_API_KEY) return null;
  logger ??= initLogger({
    apiKey: process.env.BRAINTRUST_API_KEY,
    projectId: process.env.BRAINTRUST_PROJECT_ID,
    projectName: process.env.BRAINTRUST_PROJECT_ID ? undefined : (process.env.BRAINTRUST_PROJECT ?? "My Project"),
  });
  return logger;
}

export function tracing(): { callbacks: never[]; flush: () => Promise<void> } {
  const l = getLogger();
  if (!l) return { callbacks: [], flush: async () => {} };
  return {
    // The handler matches LangChain's callback shape; the cast covers the
    // version gap between braintrust's bundled types and @langchain/core's.
    callbacks: [new BraintrustLangChainCallbackHandler({ logger: l })] as never[],
    flush: async () => {
      try {
        await flush();
      } catch (err) {
        console.error("braintrust flush failed", err);
      }
    },
  };
}
