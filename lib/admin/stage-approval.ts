import { isForwardMove } from "./matching";
import type { ProposedChange } from "./pipeline";
import { addEvent, getItem } from "./repo";

/** Apply an approved stage proposal after the caller has authorized the reviewer. */
export async function applyStageProposal(proposal: ProposedChange): Promise<boolean> {
  if (proposal.kind !== "stage" || !proposal.itemId || !proposal.stage) return false;
  const item = await getItem(proposal.itemId);
  if (item?.kind !== "application" || !isForwardMove(item.stage, proposal.stage)) return false;

  const from = item.stage;
  item.stage = proposal.stage;
  await addEvent(item, "stage-change", `${from} → ${proposal.stage} (from an email: ${proposal.reason})`, proposal.email.link);
  return true;
}
