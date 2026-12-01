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

/**
 * "logs"  (default) sends traces to the project's production logs.
 * "span"  nests them inside the span that is already open, which is what the
 *         eval runner wants so LLM calls show up under each eval case.
 * "off"   does nothing.
 */
export type TraceMode = "logs" | "span" | "off";

export function tracing(mode: TraceMode = "logs"): { callbacks: never[]; flush: () => Promise<void> } {
  if (mode === "span") {
    return { callbacks: [new BraintrustLangChainCallbackHandler()] as never[], flush: async () => {} };
  }
  const l = mode === "logs" ? getLogger() : null;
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
