import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { proposeStage } from "../admin/ingest";
import { companiesMatch } from "../admin/matching";
import { ACTIVE_STAGES, type Application } from "../admin/pipeline";
import { getItem, listItems } from "../admin/repo";
import { traceCareerOperation } from "../tracing";

const text = z.string().trim().min(1);
const id = text.max(150);
const inputWithRun = { runId: z.uuid() };
const interviewStage = z.enum(ACTIVE_STAGES).exclude(["Applied", "Offer"]);
const sources = z.array(z.url({ protocol: /^https$/ })).min(1).max(5);

function summary(item: Application) {
  return { id: item.id, company: item.company, role: item.role, stage: item.stage };
}

function result(data: Record<string, unknown>) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
}

/** Local demo. Grant access by granting the client use of its transport. */
export function createCareerServer() {
  const server = new McpServer({ name: "career-tracker", version: "0.1.0" });
  const tasks = new Map<string, Promise<boolean>>();
  const research = new Map<string, { briefing: string; citations: string[] }>();

  server.registerTool("list_applications", {
    description: "Find existing applications by company and role. An empty result or multiple results require review.",
    inputSchema: { ...inputWithRun, company: text.max(120), role: text.max(160) },
    annotations: { readOnlyHint: true },
  }, ({ runId, company, role }) => traceCareerOperation("list_applications", runId, async () => ({
    matches: (await listItems())
      .filter((item): item is Application => item.kind === "application" && companiesMatch(company, item.company)
        && item.role.toLowerCase() === role.toLowerCase())
      .slice(0, 10)
      .map(summary),
  })).then(result));

  server.registerTool("get_application", {
    description: "Retrieve the current stage and role of one application.",
    inputSchema: { ...inputWithRun, applicationId: id },
    annotations: { readOnlyHint: true },
  }, ({ runId, applicationId }) => traceCareerOperation("get_application", runId, async () => {
    const item = await getItem(applicationId);
    return { application: item?.kind === "application" ? summary(item) : null };
  }).then(result));

  server.registerTool("add_research_note", {
    description: "Store a draft briefing in the demo session. Supply only reviewed research and HTTPS source URLs.",
    inputSchema: { ...inputWithRun, applicationId: id, briefing: text.max(2200), citations: sources },
    annotations: { idempotentHint: true },
  }, ({ runId, applicationId, briefing, citations }) => traceCareerOperation("add_research_note", runId, async () => {
    if ((await getItem(applicationId))?.kind !== "application") return { status: "missing-application" };
    research.set(JSON.stringify([runId, applicationId]), { briefing, citations });
    return { status: "drafted", sourceCount: citations.length };
  }).then(result));

  server.registerTool("propose_status_update", {
    description: "Queue an interview stage for human review. This tool has no authority to apply a stage.",
    inputSchema: {
      ...inputWithRun, applicationId: id, sourceMessageId: id,
      interviewAt: z.iso.datetime({ offset: true }), stage: interviewStage, reason: text.max(400),
    },
    annotations: { idempotentHint: true },
  }, ({ runId, applicationId, sourceMessageId, interviewAt, stage, reason }) =>
    traceCareerOperation("propose_status_update", runId, async () => {
      const item = await getItem(applicationId);
      if (item?.kind !== "application") return { status: "missing-application" };
      const key = JSON.stringify([applicationId, sourceMessageId]);
      if (tasks.has(key)) {
        await tasks.get(key);
        return { status: "duplicate" };
      }
      const note = research.get(JSON.stringify([runId, applicationId]));
      const task = proposeStage(item, {
        messageId: sourceMessageId, threadId: sourceMessageId, date: new Date().toISOString(),
        direction: "in", from: "", subject: "Interview invitation", snippet: "", link: "",
      }, stage, [
        reason, `Interview at ${interviewAt}.`, note?.briefing, note?.citations.join("\n"),
      ].filter(Boolean).join("\n"));
      tasks.set(key, task);
      try {
        const proposed = await task;
        if (!proposed) tasks.delete(key);
        return { status: proposed ? "pending-review" : "no-stage-change" };
      } catch (error) {
        tasks.delete(key);
        throw error;
      }
    }).then(result));

  return server;
}
