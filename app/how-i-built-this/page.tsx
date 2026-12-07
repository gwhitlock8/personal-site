import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "@/components/Chrome";
import { profile } from "@/lib/profile";

export const metadata: Metadata = {
  title: "How I built this | Gavin Whitlock",
  description: "How I built the public Kimi K3 assistant and the private Career Ops agent, with architecture diagrams and a synthetic approval walkthrough.",
};

const steps = [
  { title: "Browser", body: "Sends your question, recent messages and persona to /api/chat.", where: "React client" },
  { title: "API route", body: "Validates input, rate-limits per visitor, keeps the last 8 turns.", where: "Next.js on Vercel" },
  { title: "Retriever", body: "BM25 ranks sections of my resume and notes against the question.", where: "LangChain BaseRetriever" },
  { title: "Prompt", body: "Rules, persona, a fixed profile, retrieved sections and history.", where: "ChatPromptTemplate" },
  { title: "Model", body: "Writes the answer from that context only.", where: "Kimi K3 via Moonshot API" },
  { title: "Stream", body: "Tokens stream back; source sections ride in a response header.", where: "ReadableStream" },
];

function Code({ children }: { children: string }) {
  return (
    <pre className="mt-4 overflow-x-auto rounded-lg border border-ink/10 bg-ink p-4 text-[13px] leading-relaxed text-[#dfe6f0]">
      <code>{children.trim()}</code>
    </pre>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-10">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-4 max-w-[42rem] space-y-4 text-[1.0125rem] leading-relaxed text-ink/85">{children}</div>
    </section>
  );
}

const careerFlow = [
  { title: "Gmail", detail: "Incoming recruiter email provides the evidence." },
  { title: "ChatGPT Dot", detail: "A scheduled check extracts the company, role and possible stage." },
  { title: "Career Ops MCP", detail: "The site validates the request, matches an application and checks for duplicates." },
  { title: "Admin review", detail: "I review the source and decide whether to apply the proposed stage." },
];

const syntheticTimeline = [
  {
    title: "The Dot queues a proposal",
    stage: "Recruiter Screen",
    description: "A fictional recruiter confirms a hiring manager interview for a synthetic application.",
    event: "Pending review",
    recorded: "Braintrust records the current and proposed stages.",
  },
  {
    title: "I approve in Admin",
    stage: "Hiring Manager",
    description: "The backend checks my session, rereads the application and applies the allowed move.",
    event: "Approved and applied",
    recorded: "Braintrust records the before and after stages under the same run ID.",
  },
];

function CareerOpsSection() {
  return (
    <section id="career-ops" aria-labelledby="career-ops-title" className="scroll-mt-8 border-t border-line py-10">
      <div className="max-w-[42rem]">
        <h2 id="career-ops-title" className="text-2xl font-semibold tracking-tight">Career Ops</h2>
        <p className="mt-4 text-[1.0125rem] leading-relaxed text-ink/85">
          I connected a scheduled ChatGPT Dot to my private job tracker so it could turn recruiter emails into
          proposals I can review. Think of each proposal as a change request. The Dot fills it out, the tracker
          checks it against the existing application, and I approve the change in Admin.
        </p>
      </div>

      <figure aria-labelledby="career-flow-caption" className="blueprint mt-6 rounded-[14px] border border-ink/15 bg-card p-5 sm:p-7">
        <figcaption id="career-flow-caption" className="text-base font-semibold">From inbox to approval</figcaption>
        <ol className="mt-4 grid gap-6 lg:grid-cols-4">
          {careerFlow.map((step, index) => (
            <li key={step.title} className="relative rounded-lg border border-line bg-card px-4 py-3">
              {index > 0 && (
                <span aria-hidden="true" className="absolute -top-6 left-4 font-semibold text-cobalt lg:-left-[19px] lg:top-3">
                  <span className="lg:hidden">↓</span><span className="hidden lg:inline">→</span>
                </span>
              )}
              <p className="font-semibold">{step.title}</p>
              <p className="mt-1 text-sm leading-snug text-slate">{step.detail}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-dashed border-line pt-3 text-sm text-slate">
          Braintrust receives scan counts, proposal outcomes, and Admin review outcomes.
        </p>
      </figure>

      <div className="mt-7 max-w-[42rem] space-y-4 text-[1.0125rem] leading-relaxed text-ink/85">
        <h3 className="text-lg font-semibold text-ink">The MCP tools</h3>
        <p>
          Model Context Protocol (MCP) lets ChatGPT discover and call the actions my site exposes. I used the
          TypeScript MCP SDK in the existing Next.js app on Vercel and Zod to define the inputs. I added the endpoint
          as a custom ChatGPT plugin and authorized it through my Admin sign-in. OAuth gives ChatGPT a token scoped
          to the recruiter endpoint.
        </p>
        <dl className="divide-y divide-line border-y border-line">
          <div className="py-3">
            <dt className="font-semibold text-ink"><code>check_recruiter_tracker</code></dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate">
              Checks that the tracker is reachable and reports counts, including when a scan finds nothing to propose.
            </dd>
          </div>
          <div className="py-3">
            <dt className="font-semibold text-ink"><code>propose_recruiter_update</code></dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate">
              Takes a Gmail reference, company, role, suggested stage and short summary. The backend queues a proposal
              only when the application match is unambiguous and the stage change is allowed.
            </dd>
          </div>
        </dl>
        <p>
          Gmail supplies the email through its own connection. The site receives the structured request and keeps a
          source link for review. Only the signed-in Admin workflow can apply a stage change. The proposal stays in
          the queue until I approve or dismiss it.
        </p>

        <h3 className="pt-2 text-lg font-semibold text-ink">What Braintrust verified</h3>
        <p>
          The backend logs each instrumented action as a timed event, called a span. A run ID saved with the proposal
          joins its creation to the later Admin decision. In a deployed test with a fictional recruiter email, I
          checked the application before and after approval and found both events under the same run ID.
        </p>
      </div>

      <figure aria-labelledby="career-audit-caption" className="mt-5 rounded-[14px] border border-line bg-card px-5 py-5 sm:px-7">
        <figcaption id="career-audit-caption" className="font-semibold">Synthetic interview approval</figcaption>
        <ol className="mt-4 space-y-0">
          {syntheticTimeline.map((entry) => (
            <li key={entry.event} className="relative grid gap-2 border-l-2 border-cobalt/35 pb-5 pl-4 last:pb-0 sm:grid-cols-2 sm:gap-8">
              <span aria-hidden="true" className="absolute -left-[5px] top-1.5 size-2 rounded-full bg-cobalt" />
              <div>
                <p className="font-semibold">{entry.title}</p>
                <p className="mt-1 text-sm text-slate">{entry.description}</p>
                <p className="mt-2 text-sm">Application stage <strong>{entry.stage}</strong></p>
              </div>
              <div className="text-sm sm:border-l sm:border-line sm:pl-5">
                <p className="font-semibold text-cobalt-deep">{entry.event}</p>
                <p className="mt-1 text-slate">{entry.recorded}</p>
              </div>
            </li>
          ))}
        </ol>
      </figure>
      <p className="mt-4 max-w-[42rem] text-sm leading-relaxed text-slate">
        Career Ops sends selected outcomes and stage labels to Braintrust without email text or contact details.
        Braintrust can verify what the site did. Gmail searches and the Dot’s internal reasoning take place outside
        the site’s instrumentation.
      </p>
    </section>
  );
}

export default function HowIBuiltThis() {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <Header />
      <main className="pb-10">
        <div className="max-w-[44rem] pb-12 pt-6">
          <h1 className="text-[2.4rem] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-5xl">
            How I built this
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-slate">
            The assistant on my homepage is a retrieval-augmented generation (RAG) app. It searches a small set of files
            about my work, then asks Kimi K3 to answer using only what it found. Here is each step and
            why I built it that way. I also built <a href="#career-ops" className="font-medium text-cobalt underline underline-offset-4">Career Ops</a>,
            a Dot that proposes updates to my private job tracker.
          </p>
        </div>

        <figure aria-label="Request flow" className="blueprint rounded-[14px] border border-ink/15 bg-card p-5 sm:p-7">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-lg border border-line bg-card p-4">
                <p className="text-[13px] font-semibold text-cobalt">Step {i + 1}</p>
                <p className="mt-1 font-semibold">{s.title}</p>
                <p className="mt-1.5 text-[13px] leading-snug text-slate">{s.body}</p>
                <p className="mt-3 border-t border-line pt-2 text-[12px] text-ink/70">{s.where}</p>
              </li>
            ))}
          </ol>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-dashed border-cobalt/40 bg-cobalt-soft/60 p-4 text-[13px] leading-snug">
              <p className="font-semibold text-cobalt-deep">Knowledge base</p>
              <p className="mt-1 text-ink/75">
                Markdown files in <code>/content</code> plus structured resume data in <code>lib/profile.ts</code>, split
                into one chunk per section at startup.
              </p>
            </div>
            <div className="rounded-lg border border-dashed border-cobalt/40 bg-cobalt-soft/60 p-4 text-[13px] leading-snug">
              <p className="font-semibold text-cobalt-deep">Upstash Redis</p>
              <p className="mt-1 text-ink/75">
                Stores chat logs and contact details, and backs the rate limiter. Optional: without it, logs go to the
                console.
              </p>
            </div>
          </div>
          <figcaption className="mt-4 text-[13px] text-slate">
            The job fit check follows the same path, but asks the model for structured JSON instead of streamed text.
          </figcaption>
        </figure>

        <Section title="Why Kimi K3">
          <p>
            I wanted to learn how a model from a different provider behaves in a real build: its reasoning settings,
            its API quirks and its cost. K3 is a 2.8-trillion-parameter mixture-of-experts model, far too big to run on
            Vercel, so I call Moonshot's hosted API.
          </p>
          <p>
            That API is OpenAI-compatible, which means LangChain's standard <code>ChatOpenAI</code> class works once it
            points at a different URL, and moving to another host later is a change of environment variables, not code:
          </p>
          <Code>{`
const model = new ChatOpenAI({
  model: "kimi-k3",
  apiKey: process.env.MOONSHOT_API_KEY,
  configuration: { baseURL: "https://api.moonshot.ai/v1" },
  modelKwargs: { reasoning_effort: "low" },
});`}</Code>
          <p>
            Two K3 details mattered. It always runs in thinking mode, and the default effort is <code>max</code>, which
            is too slow for chat, so I set it to <code>low</code>. And K3 fixes its own sampling settings, so the request
            must not include <code>temperature</code> or <code>top_p</code>. My test suite runs the chain against a fake
            server and checks for both.
          </p>
        </Section>

        <Section title="Why LangChain.js">
          <p>
            I write JavaScript and Node day to day, and Next.js runs natively on Vercel, so LangChain.js kept everything
            in one language and one repo. I use four of its building blocks: <code>Document</code> and a text splitter
            for the knowledge base, a <code>BaseRetriever</code> for search, <code>ChatPromptTemplate</code> for the
            prompt, and <code>withStructuredOutput</code> for the fit check. Each piece can be replaced on its own.
          </p>
          <Code>{`
const docs  = await retriever.invoke(question);
const chain = chatPrompt.pipe(kimi()).pipe(new StringOutputParser());
const stream = await chain.stream({ persona, profile, context: format(docs), history, question });`}</Code>
        </Section>

        <Section title="Retrieval without a vector database">
          <p>
            RAG tutorials usually start with an embeddings model and a vector store. Moonshot doesn't offer an embeddings
            endpoint, and my knowledge base is only a few thousand words, so I wrote a 60-line BM25 keyword retriever.
            It runs in memory, adds no service, and is easy to debug because you can see exactly why a section matched.
          </p>
          <p>
            Each <code>##</code> section of a markdown file becomes one chunk, so a retrieved chunk is always a complete
            thought with its heading. A short profile goes into every prompt no matter what, so basic questions never
            depend on retrieval. If the knowledge base grows, swapping in embeddings is one line, because anything that
            extends <code>BaseRetriever</code> fits the same slot.
          </p>
        </Section>

        <Section title="Structured output for the fit check">
          <p>
            When a hiring manager pastes a job description, a free-text answer is hard to scan. The fit route defines a
            Zod schema with a summary, matches with evidence, and gaps, and LangChain converts it to a JSON schema that K3
            is required to follow. The prompt asks for honest gaps, because a fit check that always says yes isn't useful.
          </p>
          <Code>{`
const model = kimi().withStructuredOutput(FitSchema, {
  name: "job_fit", method: "jsonSchema", strict: true,
});`}</Code>
        </Section>

        <Section title="What I left out, and why">
          <p>
            The public Kimi chat runs as a single chain. With tool calling, K3 requires the full assistant message, including its hidden
            reasoning, to be sent back unchanged on the next turn. That's easy to get wrong through an adapter, and a
            chain answers faster with fewer ways to fail. Contact capture uses a plain form instead of a tool call.
          </p>
          <p>
            Next I plan to move to a LangGraph agent with tools for lead capture and booking time, and to compare K3 with
            other models on the eval set below through the same interface.
          </p>
        </Section>

        <Section title="Observability and evals with Braintrust">
          <p>
            The public chat and the job description fit check send traces to Braintrust through LangChain's callback
            interface: the question, the retrieved sections, the prompt, the answer, latency and token use, tagged by
            persona and visitor session. Tracing is off unless an API key is set, it flushes before each response ends so
            Vercel can't freeze it mid-send. Career Ops uses separate, limited backend spans described below.
          </p>
          <p>
            An eval set of 24 chat questions and 3 job descriptions lives in the repo. It covers plain facts, things the
            knowledge base doesn't support, and guardrails such as phone numbers, customer names and prompt injection.
            Rule checks catch hard failures. Judge scorers, also run on Kimi K3, check each answer against the knowledge
            files and a short rubric. A K3 judge grading K3 is not independent, so the rules carry the weight.
          </p>
          <p>
            Testing it end to end found two real defects. One chat counter was shared with the fit check, so five questions
            locked a visitor out of the fit check for ten minutes. A knowledge file also said 100% net revenue retention
            where the real figure is above 100%, and the assistant repeated it faithfully. Both are fixed and covered by
            tests.
          </p>
        </Section>

        <CareerOpsSection />

        <Section title="Guardrails and privacy">
          <p>
            The system prompt limits answers to the knowledge files and tells the model to say when it doesn't know rather
            than guess. Inputs are length-capped, only recent turns are sent, and each visitor is rate-limited. API keys
            stay on the server. Visitors are told under the chat box that conversations are saved and traced.
          </p>
        </Section>

        <div className="flex flex-wrap gap-3 border-t border-line pt-10">
          <Link href="/#chat" className="rounded-md bg-cobalt px-5 py-2.5 text-sm font-medium text-white hover:bg-cobalt-deep">
            Try the assistant
          </Link>
          <a
            href={profile.links.github}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-ink px-5 py-2.5 text-sm font-medium hover:bg-ink hover:text-paper"
          >
            See the code on GitHub
          </a>
        </div>
      </main>
      <Footer />
    </div>
  );
}
