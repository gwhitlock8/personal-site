// Case Studies: short public write-ups of Gavin's work.
// Keep customers anonymous. Only state outcomes Gavin has confirmed.

export type CaseStudy = {
  slug: string;
  /** Where and when, shown above the title. */
  context: string;
  title: string;
  /** One sentence for the homepage card. */
  summary: string;
  /** The headline result, shown on the card. */
  outcome: string;
  problem: string[];
  built: string[];
  result: string[];
  stack: string[];
  /** Set when the case study lives on its own existing page. */
  href?: string;
};

export const caseStudies: CaseStudy[] = [
  {
    slug: "gcp-deployments",
    context: "ServiceNow · Advisory Solution Consultant",
    title: "GCP deployments from ServiceNow for a large US bank",
    summary:
      "A large US bank ran everything on GCP, and ServiceNow's cloud management only deployed to AWS and Azure. I built the POC that closed the gap, and ServiceNow later released it as a product offering.",
    outcome: "In-policy requests provisioned without waiting on approval; later released as a product offering",
    problem: [
      "ServiceNow's cloud management in ITOM deployed through Terraform to AWS and Azure, but not GCP.",
      "A large US bank ran its entire cloud footprint on GCP, so it couldn't use the product to deploy.",
      "Without strong guardrails and policy enforcement, anyone outside the cloud engineering team needed manual approval to provision a service or resource.",
    ],
    built: [
      "Worked with the bank's engineers on a POC that orchestrated and stood up workflows in GCP, using infrastructure-as-code tools (Terraform) and API connections.",
      "Built a custom catalog that let the end user choose which components and services were deployed into their GCP project.",
      "Added the policy check. A request inside the bank's policy was provisioned automatically, and one outside it was routed to a human for approval.",
      "The POC kept an accurate inventory of everything it deployed, tagged the resources appropriately and surfaced opportunities for cost optimization.",
    ],
    result: [
      "Automating the approval step cut provisioning time significantly, because only out-of-policy requests waited on a person.",
      "It was eventually released as an offering within the product, which had previously supported only AWS and Azure.",
    ],
    stack: ["ServiceNow ITOM", "Terraform", "GCP", "Custom service catalog"],
  },
  {
    slug: "proposal-workflow",
    context: "DevRev · Solutions Engineer",
    title: "An AI proposal workflow for a fractional CFO firm",
    summary:
      "A fractional CFO firm took about two weeks to turn a discovery call into a proposal. I built a workflow that does it in two hours, with a CPA reviewing every one before it goes out.",
    outcome: "Proposals went from about two weeks to two hours",
    problem: [
      "A fractional CFO firm took about two weeks to turn a discovery call into a proposal for its small and mid-size clients, and CRM admin work slowed its team down.",
      "Their Head of Business Development pushed to fix it. The firm's one rule was that a CPA or fractional CFO reviews every proposal before it goes out.",
    ],
    built: [
      "I built the POC on DevRev Grow, DevRev's AI CRM, around that review step.",
      "When notes from a discovery call came in, a workflow parsed them to work out what the prospect needed, researched the company (location, size, headcount) and looked through past proposals for similar ones.",
      "AI drafted a new proposal for the firm's CPAs and fractional CFOs to review. Once they approved it, the workflow pulled the prospect's contact details from the CRM and sent the proposal.",
      "Grow also automated CRM hygiene, so records stayed current without manual entry.",
    ],
    result: [
      "The workflow cut the time from discovery call to proposal from about two weeks to two hours.",
    ],
    stack: ["DevRev Grow", "AI workflows", "CRM automation"],
  },
  {
    slug: "demo-builder",
    context: "DevRev · Solutions Engineer",
    title: "Dia, a command-line demo builder for DevRev",
    summary:
      "Setting up realistic demo data by hand for every prospect was slow, so I built a tool that does it from a plain-English brief and cleans up afterward.",
    outcome: "Custom demo environments in a couple of hours, not a couple of days",
    problem: [
      "Showing DevRev's AI context layer works best on data shaped like what a prospect keeps in its systems of record, and setting that up by hand for every demo took a couple of days.",
    ],
    built: [
      "Built Dia, a command-line tool (TypeScript) on GitHub as devrev-implementation-agent. You describe the demo in plain English and Claude writes a blueprint of what to create.",
      "A deterministic planner validates the blueprint and turns it into an ordered list of steps. An executor runs them against the DevRev API, creating products, capabilities, tickets, articles, accounts, contacts and more, with retries, a resume option and an audit log.",
      "Dia takes the industry and the sales engineer's discovery notes, seeds the instance with relevant synthetic data, and builds workflows and processes around that data. It also writes a click-by-click demo narrative, and ships with blueprints for migrations from Jira, ServiceNow, Zendesk, Freshdesk and HubSpot.",
      "When the demo is over, one command deletes everything Dia created, in dependency order.",
    ],
    result: [
      "A custom demo environment now takes a couple of hours instead of a couple of days, so the sales engineer spends the time on the details of the demo instead of building the narrative from scratch.",
      "It's reusable for any prospect and tears down cleanly afterward.",
    ],
    stack: ["TypeScript", "Claude API", "DevRev REST API and MCP", "Jira, ServiceNow and Zendesk blueprints"],
  },
  {
    slug: "this-site",
    context: "Personal project",
    title: "This site and its AI assistant",
    summary:
      "A RAG assistant over my resume and notes, built with LangChain.js and Kimi K3 and traced and evaluated in Braintrust, plus a private job-search tracker that reads my email and drafts tailored resumes.",
    outcome: "Live on this page; ask it anything",
    problem: [],
    built: [],
    result: [],
    stack: ["Next.js", "LangChain.js", "Kimi K3", "Braintrust", "Vercel", "Upstash Redis", "Vercel Blob"],
    href: "/how-i-built-this",
  },
];

export function getCaseStudy(slug: string) {
  return caseStudies.find((c) => c.slug === slug && !c.href);
}
