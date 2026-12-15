import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createHostedCareerServer } from "../lib/career-agent/hosted";
import { mergeScope, recruiterScope, scope } from "../lib/career-agent/oauth";
import { addEvent, getItem, getProposal, saveProposal, linkThread, listEvents, saveItem, threadItem } from "../lib/admin/repo";
import { transitionMerge } from "../lib/admin/merge";
import { adminDb } from "../lib/admin/db";
import type { Opportunity } from "../lib/admin/pipeline";

for (const key of ["ADMIN_KV_REST_API","UPSTASH_REDIS_REST","KV_REST_API"])
  for (const suffix of ["_TOKEN","_URL"]) delete process.env[key+suffix];
process.env.ADMIN_STORE = "memory";
const db = adminDb();
const now = "2025-01-01T00:00:00.000Z";
const fixture = (id:string):Opportunity => ({id,kind:"opportunity",company:"Synthetic",role:"Sample",status:"open",
  createdAt:now,updatedAt:now,lastEventAt:now});
async function connect(permission:typeof scope | typeof mergeScope | typeof recruiterScope) {
  const [a,b] = InMemoryTransport.createLinkedPair();
  const server = createHostedCareerServer(permission);
  const client = new Client({name:"fixture",version:"1"});
  await Promise.all([server.connect(a),client.connect(b)]);
  return client;
}
const client = await connect(mergeScope);
const call = async (name:string,args:Record<string,unknown>) => {
  const result = await client.callTool({name,arguments:args});
  if(result.isError) throw Error(JSON.stringify(result.content));
  return result.structuredContent as Record<string,any>;
};
const names = (await client.listTools()).tools.map(t=>t.name);
assert.equal(names.length,5);
assert.ok(!names.some(n => n.includes("approve")));
for(const permission of [scope,recruiterScope] as const) {
  const other = await connect(permission);
  assert.ok(!(await other.listTools()).tools.some(t => names.includes(t.name)));
  await other.close();
}
const a=fixture("keep"), b=fixture("archive");
await saveItem(a); await saveItem(b);
const event=await addEvent(b,"note","private synthetic note","https://example.invalid/source",new Date(now));
const original=await db.get("item:archive");
const request={keep:a.id,archive:b.id,crossType:false};
const preview=()=>call("preview_tracker_merge",request);
const first=await preview();
assert.equal((await preview()).fingerprint,first.fingerprint);
assert.equal((await call("apply_tracker_merge",{fingerprint:first.fingerprint})).status,"approval-required");
assert.equal((await transitionMerge(first.fingerprint,"approve")).status,"approved");
await linkThread("synthetic-thread",b.id);
assert.equal((await call("apply_tracker_merge",{fingerprint:first.fingerprint})).status,"stale");
assert.equal(await threadItem("synthetic-thread"),b.id);
assert.ok(await getItem(b.id));
for (const owner of [a.id,b.id]) {
  const reviewed = await preview();
  await transitionMerge(reviewed.fingerprint,"approve");
  const proposal = {id:"proposal-" + owner,kind:"attach" as const,itemId:owner,candidateIds:[owner],
    createdAt:now,reason:"synthetic",email:{messageId:"synthetic",threadId:"test-thread",from:"",subject:"private fixture subject",
      snippet:"private fixture snippet",date:now,direction:"in" as const,link:"https://example.invalid/message"}};
  await saveProposal(proposal);
  assert.equal((await call("apply_tracker_merge",{fingerprint:reviewed.fingerprint})).status,"stale");
  assert.deepEqual(await getProposal(proposal.id),proposal);
  assert.equal(await db.get("merge:archive:" + b.id),null);
  assert.equal(await threadItem("synthetic-thread"),b.id);
}
const second=await preview();
assert.ok(second.plan.changes.some((c:{id:string}) => c.id === "proposal-archive"));
assert.ok(!JSON.stringify(second).includes("private fixture"));
await transitionMerge(second.fingerprint,"approve");
const apply=()=>call("apply_tracker_merge",{fingerprint:second.fingerprint});
const [one,two]=await Promise.all([apply(),apply()]);
assert.equal(one.status,"applied"); assert.deepEqual(two,one); assert.deepEqual(await apply(),one);
assert.equal(await db.get("item:archive"),original);
assert.deepEqual(await listEvents(a.id),[event]);
for (const owner of [a.id,b.id]) {
  const p = await getProposal("proposal-" + owner);
  assert.equal(p?.itemId,a.id); assert.deepEqual(p?.candidateIds,[a.id]);
  assert.equal(p?.email.snippet,"private fixture snippet");
}
assert.equal(await threadItem("synthetic-thread"),a.id);
assert.equal(await getItem(b.id),null);
await assert.rejects(saveItem(b));
const detail=await call("get_tracker_record",{id:a.id});
assert.equal(detail.history[1].events[0].id,event.id);
assert.ok(!JSON.stringify(detail).includes("private synthetic note"));
assert.equal((await call("list_tracker_records",{})).total,1);
const app={...fixture("app"),kind:"application" as const,stage:"Applied" as const,source:"manual" as const,appliedOn:"2025-01-01"};
await saveItem(app);await saveItem(fixture("opp"));
await assert.rejects(call("preview_tracker_merge",{keep:"app",archive:"opp"}));
await assert.rejects(call("preview_tracker_merge",{keep:"opp",archive:"app",crossType:true}));
const cross=await call("preview_tracker_merge",{keep:"app",archive:"opp",crossType:true});
await transitionMerge(cross.fingerprint,"approve");
await addEvent(app,"note","changed");
assert.equal((await call("get_merge_status",{fingerprint:cross.fingerprint})).status,"stale");
const fresh=await call("preview_tracker_merge",{keep:"app",archive:"opp",crossType:true});
await transitionMerge(fresh.fingerprint,"approve");
assert.equal((await call("apply_tracker_merge",{fingerprint:fresh.fingerprint})).status,"applied");
assert.ok(await getItem("app"));
await saveItem({...app,id:"distinct",appliedOn:"2025-08-01"});
await assert.rejects(call("preview_tracker_merge",{keep:"app",archive:"distinct"}));
await client.close();
console.log("Passed synthetic MCP merge, history, privacy, replay, stale approval, and scope tests.");

const commentRepo = await import("../lib/admin/repo");
const commentItem = fixture("comment-edit");
await saveItem(commentItem);
const comment = await addEvent(commentItem, "note", "Interview timne", undefined, new Date(now));
const historyEvent = await addEvent(commentItem, "created", "Original creation");
const beforeCommentEdit = await getItem(commentItem.id);
await commentRepo.editTimelineNote(commentItem.id, comment.id, comment.summary, "Interview time");
assert.deepEqual(await listEvents(commentItem.id), JSON.parse(JSON.stringify([historyEvent, { ...comment, summary: "Interview time" }])));
assert.deepEqual(await getItem(commentItem.id), beforeCommentEdit);
await assert.rejects(() => commentRepo.editTimelineNote(commentItem.id, comment.id, comment.summary, "Stale edit"));
await assert.rejects(() => commentRepo.editTimelineNote(commentItem.id, historyEvent.id, historyEvent.summary, "Changed history"));
await assert.rejects(() => commentRepo.editTimelineNote(a.id, comment.id, "Interview time", "Wrong owner"));
console.log("Passed timeline comment edits, stale submissions, and event ownership checks.");
