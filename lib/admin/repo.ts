import { randomUUID } from "node:crypto";
import { adminDb, type Check, type Write } from "./db";
import type { EventKind, EventRecord, Item, ProposedChange } from "./pipeline";

// Storage layout in the admin database:
//   items          sorted set of item ids, scored by updatedAt
//   item:<id>      JSON of an Application or Opportunity
//   events:<id>    list of Event JSON, newest first

const itemKey = (id: string) => `item:${id}`;
const eventsKey = (id: string) => `events:${id}`;

export const newId = () => randomUUID();

export async function listItems(): Promise<Item[]> {
  const db = adminDb();
  const ids = await db.zrevAll("items");
  const raw = await db.mget(ids.map(itemKey));
  return raw.filter((r): r is string => !!r).map((r) => JSON.parse(r) as Item);
}

export async function getItem(id: string): Promise<Item | null> {
  const [raw, archived] = await adminDb().mget([itemKey(id), "merge:archive:" + id]);
  return raw && !archived ? JSON.parse(raw) as Item : null;
}

function active(id: string): Check {
  return { kind: "get", key: "merge:archive:" + id, value: null };
}

async function writeItem(item: Item, extra: Write[] = []) {
  const related = item.kind === "application" ? item.opportunityId : item.applicationId;
  const checks = [active(item.id)];
  // Historical cross-type links retained by a merge may still point to its archive.
  if (related) {
    const old = await adminDb().get(itemKey(item.id));
    const previous: Item | null = old ? JSON.parse(old) : null;
    const prior = previous?.kind === "application" ? previous.opportunityId : previous?.applicationId;
    if (prior !== related) checks.push(active(related));
    checks.push({kind:"get", key:itemKey(item.id), value:old});
  }
  item.updatedAt = new Date().toISOString();
  if (!await adminDb().compareWrite(checks, [
    {kind:"set",key:itemKey(item.id),value:JSON.stringify(item)},
    {kind:"index",key:"items",value:item.id,score:Date.parse(item.updatedAt)}, ...extra]))
    throw Error("Record changed or archived. Reload the tracker.");
}
export async function saveItem(item: Item): Promise<void> { await writeItem(item); }

export async function deleteItem(id: string): Promise<void> {
  if (!await adminDb().compareWrite([active(id), {kind:"members",key:"merge:sources:" + id,value:[]}], [
    {kind:"remove",key:"items",value:id}, {kind:"delete",key:itemKey(id),value:""},
    {kind:"delete",key:eventsKey(id),value:""}])) throw Error("Merged history is retained.");
}

export async function listEvents(id: string, includeMerged = true): Promise<EventRecord[]> {
  const db = adminDb();
  const owners = includeMerged ? [id, ...await db.zrevAll("merge:sources:" + id)] : [id];
  const lists = await Promise.all(owners.map(owner => db.lrange(eventsKey(owner))));
  return lists.flat().map(r => JSON.parse(r) as EventRecord).sort((a,b) => b.at.localeCompare(a.at));
}

export async function addEvent(item: Item, kind: EventKind, summary: string, link?: string, at = new Date()) {
  const event: EventRecord = { id: newId(), at: at.toISOString(), kind, summary, link };
  if (event.at > item.lastEventAt) item.lastEventAt = event.at;
  await writeItem(item,[{kind:"push",key:eventsKey(item.id),value:JSON.stringify(event)}]);
  return event;
}

export function isEditableTimelineNote(event: EventRecord) {
  return event.kind === "note" && event.summary !== "Pursued; became an Application" && event.summary !== "Declined";
}

/** Replace an owned note in place without changing its date or the application record. */
export async function editTimelineNote(id: string, eventId: string, original: string, summary: string) {
  const db = adminDb();
  const key = eventsKey(id);
  const [record, history] = await Promise.all([db.get(itemKey(id)), db.lrange(key)]);
  const index = history.findIndex((raw) => (JSON.parse(raw) as EventRecord).id === eventId);
  const event = index < 0 ? null : JSON.parse(history[index]) as EventRecord;
  if (!record || !event || !isEditableTimelineNote(event) || event.summary !== original) {
    throw Error("This note changed or can no longer be edited.");
  }

  const updated = [...history];
  updated[index] = JSON.stringify({ ...event, summary });
  const saved = await db.compareWrite(
    [active(id), { kind: "get", key: itemKey(id), value: record }, { kind: "list", key, value: history }],
    [{ kind: "delete", key, value: "" }, ...updated.reverse().map((value): Write => ({ kind: "push", key, value }))],
  );
  if (!saved) throw Error("The timeline changed. Reload before editing the note.");
}

// ---- Email bookkeeping ----
//   seen:<messageId>    a message already processed (kept a year)
//   thread:<threadId>   the item a Gmail thread belongs to
//   proposals           sorted set of Proposed Change ids, by createdAt
//   proposal:<id>       JSON of a Proposed Change

const YEAR = 365 * 86_400;

export async function wasSeen(messageId: string) {
  return (await adminDb().get(`seen:${messageId}`)) !== null;
}
export async function markSeen(messageId: string) {
  await adminDb().set(`seen:${messageId}`, "1", YEAR);
}

export async function threadItem(threadId: string) {
  return adminDb().get(`thread:${threadId}`);
}
export async function linkThread(threadId: string, itemId: string) {
  const db = adminDb();
  if (!await db.compareWrite([active(itemId)], [
    {kind:"set",key:`thread:${threadId}`,value:itemId}, {kind:"index",key:"threads",value:threadId,score:Date.now()}]))
    throw Error("Thread target was archived.");
}
/** Thread ids tied to items, so the Gmail script can check them for new messages. */
export async function trackedThreads(): Promise<string[]> {
  return adminDb().zrevAll("threads");
}

export async function saveProposal(p: ProposedChange, options?: { ifAbsent?: boolean }) {
  const db = adminDb();
  const key = `proposal:${p.id}`;
  const checks = [...new Set([p.itemId,...(p.candidateIds ?? [])].filter((id): id is string => !!id))].map(active);
  if (options?.ifAbsent) checks.push({kind:"get",key,value:null});
  return db.compareWrite(checks, [{kind:"set",key,value:JSON.stringify(p)},
    {kind:"index",key:"proposals",value:p.id,score:Date.parse(p.createdAt)}]);
}
export async function getProposal(id: string): Promise<ProposedChange | null> {
  const raw = await adminDb().get(`proposal:${id}`);
  return raw ? (JSON.parse(raw) as ProposedChange) : null;
}
export async function listProposals(): Promise<ProposedChange[]> {
  const db = adminDb();
  const ids = await db.zrevAll("proposals");
  const raw = await db.mget(ids.map((id) => `proposal:${id}`));
  return raw.filter((r): r is string => !!r).map((r) => JSON.parse(r) as ProposedChange);
}
export async function removeProposal(id: string) {
  const db = adminDb();
  await db.zrem("proposals", id);
  await db.del(`proposal:${id}`);
}

// ---- Model budget ----
// Moonshot's rate limit covers the whole account and is shared with the public
// chat assistant. Email classification takes at most ADMIN_MODEL_RPM calls a
// minute (default 50, half of the Tier 2 limit of 100), leaving the rest for
// visitors. Set ADMIN_MODEL_RPM in Vercel when the Moonshot tier changes.

export function modelCallsPerMinute(): number {
  const n = Number(process.env.ADMIN_MODEL_RPM);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 50;
}

/** Reserves one Kimi call for email classification; false when this minute's budget is used. */
export async function takeModelBudget(): Promise<boolean> {
  const minute = Math.floor(Date.now() / 60_000);
  return (await adminDb().incr(`model-budget:${minute}`, 120)) <= modelCallsPerMinute();
}
