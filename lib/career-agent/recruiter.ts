import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { adminDb } from "../admin/db";
import { normalizeCompany } from "../admin/matching";
import { STAGES } from "../admin/pipeline";
import { listItems, threadItem } from "../admin/repo";
import { queueStageProposal } from "../admin/stage-proposal";
import { traceCareerOperation } from "../tracing";

const gmailId = z.string().regex(/^[0-9a-f]{8,32}$/i);
export const recruiterInput = {
  messageId: gmailId,
  threadId: gmailId,
  receivedAt: z.iso.datetime({ offset: true }),
  company: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(160),
  stage: z.enum(STAGES).exclude(["Applied", "Withdrawn", "Accepted"]),
  reason: z.string().trim().min(1).max(350),
};

const schema = z.object(recruiterInput);
const normalizeRole = (s: string) => s.toLowerCase().trim().replace(/\s+/g, " ");

export async function proposeFromRecruiterEmail(input: z.infer<typeof schema>) {
  const runId = randomUUID();
  return traceCareerOperation("career.hosted.recruiter_proposal", runId, async () => {
    const age = Date.now() - Date.parse(input.receivedAt);
    if (age < -300_000 || age > 7 * 86_400_000) return { status: "outside-monitoring-window", runId };

    const company = normalizeCompany(input.company);
    const role = normalizeRole(input.role);
    const thread = await threadItem(input.threadId);
    const matches = (await listItems()).filter((item) =>
      item.kind === "application" && !item.id.startsWith("career-ops-synthetic-") &&
      company && normalizeCompany(item.company) === company && normalizeRole(item.role) === role &&
      (!thread || thread === item.id));
    if (matches.length !== 1) return { status: matches.length ? "ambiguous-match" : "no-match", runId };
    const [item] = matches;
    const key = "career:handled:" + createHash("sha256").update(input.messageId.toLowerCase()).digest("hex");
    const handled = await adminDb().get(key);
    if (handled) return { status: "already-handled", runId: handled };
    const proposed = await queueStageProposal(item, {
      messageId: input.messageId, threadId: input.threadId,
      date: new Date(input.receivedAt).toISOString(), direction: "in",
      from: "", subject: "Recruiter email", snippet: "",
      link: `https://mail.google.com/mail/u/0/#all/${input.threadId}`,
    }, input.stage, input.reason, runId);

    const proposalRunId = proposed.careerRunId ?? runId;
    await adminDb().set(key, proposalRunId, 8 * 86_400);
    return { status: proposed.status, runId: proposalRunId, ...("stage" in item ? { stageBefore: item.stage } : {}), proposedStage: input.stage };
  });
}
