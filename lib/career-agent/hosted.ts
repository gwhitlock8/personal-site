import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { adminDb } from "../admin/db";
import { isForwardMove } from "../admin/matching";
import { getItem, getProposal, saveItem, saveProposal } from "../admin/repo";
import { registerMergeTools } from "./merge-tools";
import { mergeScope, recruiterScope, scope } from "./oauth";
import { proposeFromRecruiterEmail, recruiterInput } from "./recruiter";
import { traceCareerOperation } from "../tracing";

const id = "career-ops-synthetic-interview";
const proposalId = "career-ops-synthetic-hiring-manager";

export async function seedHostedCareerDemo() {
  if (await getItem(id)) return;
  const now = new Date().toISOString();
  await saveItem({
    id, kind: "application", company: "Career Ops Demo (Synthetic)", role: "Solutions Architect",
    stage: "Recruiter Screen", source: "manual", appliedOn: now.slice(0, 10),
    createdAt: now, updatedAt: now, lastEventAt: now, notes: "Synthetic Career Ops integration test.",
  });
}

function result(data: Record<string, unknown>) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
}

export function createHostedCareerServer(permission: typeof scope | typeof recruiterScope | typeof mergeScope = scope) {
  const server = new McpServer({ name: "career-ops-tracker", version: "0.1.0" });

  if (permission === mergeScope) {
    registerMergeTools(server);
    return server;
  }
  if (permission === recruiterScope) {
    server.registerTool("check_recruiter_tracker", {
      description: "Check tracker connectivity and record optional aggregate Gmail scan counts in Braintrust, including no-op scans. Reads no application or email contents and makes no tracker changes.",
      inputSchema: {
        scanned: z.number().int().min(0).max(100).optional(),
        eligible: z.number().int().min(0).max(100).optional(),
      },
      annotations: { readOnlyHint: true },
      _meta: { securitySchemes: [{ type: "oauth2", scopes: [recruiterScope] }] },
    }, async ({ scanned, eligible }) => {
      const runId = randomUUID();
      return result(await traceCareerOperation("career.hosted.recruiter_scan", runId, async () => {
        await adminDb().get("career:tracker-health");
        const counts = scanned !== undefined && eligible !== undefined && eligible <= scanned ? { scanned, eligible } : {};
        return { status: "tracker-reachable", runId, ...counts };
      }));
    });

    server.registerTool("propose_recruiter_update", {
      description: "Match one recent incoming recruiter email to an existing application and queue a proposal for Admin review. Send the Gmail identifiers, exact company and role, and a brief paraphrase. Never include raw email or private contact details. This tool cannot apply stages.",
      inputSchema: recruiterInput,
      annotations: { idempotentHint: true, destructiveHint: false },
      _meta: { securitySchemes: [{ type: "oauth2", scopes: [recruiterScope] }] },
    }, async (input) => result(await proposeFromRecruiterEmail(input)));
    return server;
  }

  server.registerTool("get_test_application", {
    description: "Read the current stage of the synthetic Career Ops application and any pending interview proposal.",
    annotations: { readOnlyHint: true },
    inputSchema: {},
  }, async () => {
    const item = await getItem(id);
    const pending = await getProposal(proposalId);
    if (item?.kind !== "application") return result({ status: "fixture-missing" });
    return result({
      applicationId: item.id, company: item.company, role: item.role, stage: item.stage,
      pendingProposal: pending ? { stage: pending.stage, runId: pending.careerRunId } : null,
    });
  });

  server.registerTool("propose_test_interview", {
    description: "Submit the synthetic interview for Admin review. The tracker stage changes only after Admin approves it.",
    annotations: { idempotentHint: true, destructiveHint: false },
    inputSchema: {
      interviewAt: z.iso.datetime({ offset: true }),
      prepNote: z.string().trim().min(1).max(1200),
      citations: z.array(z.url({ protocol: /^https$/ })).min(1).max(3),
    },
  }, async ({ interviewAt, prepNote, citations }) => {
    const runId = randomUUID();
    return result(await traceCareerOperation("career.hosted.propose_interview", runId, async () => {
      const existing = await getProposal(proposalId);
      if (existing) return { status: "already-pending", runId: existing.careerRunId };
      const item = await getItem(id);
      if (item?.kind !== "application" || !isForwardMove(item.stage, "Hiring Manager")) {
        return { status: "no-stage-change" };
      }
      const proposed = await saveProposal({
        id: proposalId, kind: "stage", itemId: id, stage: "Hiring Manager", careerRunId: runId,
        createdAt: new Date().toISOString(),
        email: {
          messageId: proposalId, threadId: proposalId, from: "", subject: "Synthetic Career Ops interview",
          snippet: "", date: new Date().toISOString(), direction: "in", link: "",
        },
        reason: [`Synthetic interview at ${interviewAt}.`, prepNote, ...citations].join("\n"),
      }, { ifAbsent: true });
      if (!proposed) return { status: "already-pending", runId: (await getProposal(proposalId))?.careerRunId };
      return { status: "pending-review", runId, stageBefore: item.stage, proposedStage: "Hiring Manager" };
    }));
  });

  return server;
}
