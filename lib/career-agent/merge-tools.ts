import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { adminDb } from "../admin/db";
import { listItems, listProposals } from "../admin/repo";
import type { Item, EventRecord } from "../admin/pipeline";
import { previewMerge, transitionMerge, mergeStatus, summary } from "../admin/merge";
import { mergeScope } from "./oauth";

const id = z.string().min(1).max(200);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const meta = { securitySchemes: [{ type: "oauth2", scopes: [mergeScope] }] };
const read = { readOnlyHint: true };
function result(data: Record<string, unknown>) {
  return { structuredContent: data, content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}
export function registerMergeTools(server: McpServer) {
  server.registerTool("list_tracker_records", { description: "List active opportunities and applications.", _meta: meta,
    inputSchema: { kind: z.enum(["application","opportunity"]).optional(), offset: z.number().int().nonnegative().default(0) },
    annotations: read }, async ({kind,offset}) => {
    const items = (await listItems()).filter(i => !kind || kind === i.kind);
    return result({ records: items.slice(offset,offset+50).map(summary), total: items.length });
  });
  server.registerTool("get_tracker_record", { description: "Read a record and its related history identifiers and timestamps.", _meta: meta,
    inputSchema: { id }, annotations: read }, async ({id}) => {
    const db = adminDb(), raw = await db.get("item:" + id);
    if (!raw) return result({ status: "missing" });
    const owners = [id,...await db.zrevAll("merge:sources:" + id)];
    const history = await Promise.all(owners.map(async owner => {
      const events = (await db.lrange("events:" + owner)).map(s => JSON.parse(s) as EventRecord);
      return { owner, events: events.map(({id,kind,at}) => ({id,kind,at})) };
    }));
    const item = JSON.parse(raw) as Item;
    const proposals = (await listProposals()).filter(p => p.itemId === id || p.candidateIds?.includes(id))
      .map(({id,kind,createdAt}) => ({id,kind,createdAt}));
    const children = (await listItems()).filter(i => (i.kind === "application" ? i.opportunityId : i.applicationId) === id)
      .map(summary);
    return result({ record: summary(item), relatedId: item.kind === "application" ? item.opportunityId : item.applicationId,
      history, proposals, children, createdAt:item.createdAt, lastEventAt:item.lastEventAt, archiveReceipt: await db.get("merge:archive:" + id) });
  });
  server.registerTool("preview_tracker_merge", { description: "Propose which tracker record to keep and which to mark as a duplicate. Creates an exact merge plan for Admin approval. Enable cross-type cleanup only to keep an application and archive its duplicate opportunity.", _meta: meta,
    inputSchema: { keep:id.describe("ID of the posting record to keep"), archive:id.describe("ID of the duplicate posting record to archive after approval"), crossType:z.boolean().default(false) } }, async input => result(await previewMerge(input)));
  server.registerTool("get_merge_status", { description: "Read the exact merge plan, approval state, or audit receipt.", _meta: meta,
    annotations:read, inputSchema:{ fingerprint } }, async input => result(await mergeStatus(input.fingerprint)));
  server.registerTool("apply_tracker_merge", { description: "Apply an unchanged merge plan approved in Admin.", _meta: meta,
    annotations:{ destructiveHint:true, idempotentHint:true }, inputSchema:{fingerprint} },
    async input => result(await transitionMerge(input.fingerprint,"apply")));
}
