import { createHash } from "node:crypto";
import { isForwardMove } from "./matching";
import type { EmailRef, Item, ProposedChange, Stage } from "./pipeline";
import { getProposal, listProposals, saveProposal } from "./repo";

/** One pending proposal per application and target stage, shared across both email paths. */
export async function queueStageProposal(
  item: Item, email: EmailRef, stage: Stage | undefined, reason: string, careerRunId?: string,
): Promise<{ status: "pending-review" | "already-pending" | "no-stage-change"; careerRunId?: string }> {
  if (item.kind !== "application" || !stage || !isForwardMove(item.stage, stage)) {
    return { status: "no-stage-change" };
  }
  const existing = (await listProposals()).find((p) => p.kind === "stage" && p.itemId === item.id && p.stage === stage);
  if (existing) return { status: "already-pending", careerRunId: existing.careerRunId };

  const id = "stage-" + createHash("sha256").update(JSON.stringify([item.id, stage])).digest("hex");
  const p: ProposedChange = { id, createdAt: new Date().toISOString(), kind: "stage", itemId: item.id, stage, email, reason, careerRunId };
  if (await saveProposal(p, { ifAbsent: true })) return { status: "pending-review" };
  const winner = await getProposal(id);
  if (winner) return { status: "already-pending", careerRunId: winner.careerRunId };
  return { status: "no-stage-change" };
}
