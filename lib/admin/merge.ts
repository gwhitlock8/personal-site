import { createHash } from "node:crypto";
import { adminDb, type Check, type Write } from "./db";
import type { Item, ProposedChange } from "./pipeline";

export type MergeRequest = { keep: string; archive: string; crossType: boolean };
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const planKey = (fp: string) => "merge:plan:" + fp;
const stateKey = (fp: string) => "merge:state:" + fp;
const get = (key: string, value: string | null): Check => ({ kind: "get", key, value });
const set = (key: string, value: string): Write => ({ kind: "set", key, value });
export function summary(i: Item) {
  return { id: i.id, kind: i.kind, company: i.company, role: i.role, updatedAt: i.updatedAt,
    stage: i.kind === "application" ? i.stage : i.status };
}

async function snapshot(request: MergeRequest) {
  const { keep, archive, crossType } = request;
  if (keep === archive) throw Error("Choose two different records.");
  const db = adminDb();
  const checks: Check[] = [];
  const revisions: [string, string][] = [];
  const writes: Write[] = [];
  const changes: { action: string; id: string }[] = [];
  function track(key: string, value: unknown) { revisions.push([key, hash(value)]); }
  async function members(key: string) {
    const value = (await db.zrevAll(key)).sort();
    checks.push({ kind: "members", key, value });
    return value;
  }
  async function entries(index: string, prefix: string) {
    const ids = await members(index);
    const values = await db.mget(ids.map(id => prefix + id));
    return ids.flatMap((id, n) => {
      const key = prefix + id, raw = values[n];
      checks.push(get(key, raw));
      return raw === null ? [] : [{ id, key, raw }];
    });
  }
  const items = (await entries("items", "item:")).map(e => ({ ...e, item: JSON.parse(e.raw) as Item }));
  const a = items.find(e => e.id === keep)?.item, b = items.find(e => e.id === archive)?.item;
  if (!a || !b) throw Error("Both records must be active.");
  const norm = (s: string) => s.trim().toLowerCase();
  if (norm(a.company) !== norm(b.company)) throw Error("Companies differ.");
  if (a.kind !== b.kind && !(crossType && a.kind === "application" && b.kind === "opportunity"))
    throw Error("Explicit cross-type cleanup must retain the application.");
  if (a.kind === "application" && b.kind === "application" &&
    (norm(a.role) !== norm(b.role) || a.appliedOn !== b.appliedOn || (a.url && b.url && a.url !== b.url)
    || (a.opportunityId && b.opportunityId && a.opportunityId !== b.opportunityId)))
    throw Error("The applications have distinct identifying details.");
  if (b.kind === "opportunity" && b.applicationId &&
    (a.kind === "application" ? b.applicationId !== keep : a.applicationId && b.applicationId !== a.applicationId))
    throw Error("Opportunity links a distinct application.");
  const history = [];
  for (const id of [keep, archive]) {
    const prior = await members("merge:sources:" + id);
    track("sources:" + id, prior);
    if (prior.length && id === archive) throw Error("Retain the record with previously consolidated history.");
    for (const owner of [id, ...prior]) {
      const events = await db.lrange("events:" + owner);
      checks.push({ kind: "list", key: "events:" + owner, value: events });
      track("events:" + owner, events);
      history.push({ owner, events: events.map(raw => {
        const { id, at, kind } = JSON.parse(raw);
        return { id, at, kind };
      }) });
      for (const key of ["resume:app:" + owner, "item:" + owner]) {
        const raw = await db.get(key);
        checks.push(get(key, raw)); track(key, raw);
      }
    }
  }
  const outgoing = [a,b].map(item => item.kind === "application" ? item.opportunityId : item.applicationId);
  for (const { id, key, item, raw } of items) {
    const ref = item.kind === "application" ? item.opportunityId : item.applicationId;
    if (id === keep || id === archive || outgoing.includes(id) || ref === keep || ref === archive) track(key, raw);
    if (ref !== archive || id === archive || a.kind !== b.kind) continue;
    const field = item.kind === "application" ? "opportunityId" : "applicationId";
    writes.push(set(key, JSON.stringify({ ...item, [field]: keep })));
    changes.push({ action: "redirect " + field, id });
  }
  const linked = items.filter(e => e.item.kind === "application" && (e.item.opportunityId === keep || e.item.opportunityId === archive));
  if (b.kind === "opportunity" && a.kind === "application" && linked.some(e => e.id !== keep))
    throw Error("Opportunity has a distinct application.");
  const survivor = { ...a };
  if (a.kind === b.kind) {
    const related = b.kind === "application" ? b.opportunityId : b.applicationId;
    const existing = a.kind === "application" ? a.opportunityId : a.applicationId;
    if (related && !existing) {
      const field = a.kind === "application" ? "opportunityId" : "applicationId";
      Object.assign(survivor, { [field]: related });
      changes.push({ action: "retain " + field, id: related });
    }
  }
  if (b.lastEventAt > a.lastEventAt) {
    survivor.lastEventAt = b.lastEventAt;
    changes.push({action:"retain latest activity timestamp", id:keep});
  }
  if (JSON.stringify(survivor) !== JSON.stringify(a)) {
    writes.push(set("item:" + keep, JSON.stringify(survivor)));
  }
  const jobRefs = new Map<string, string[]>();
  for (const {id, key, raw} of await entries("jobs", "job:")) {
    const job = JSON.parse(raw);
    if (job.applicationId !== keep && job.applicationId !== archive) continue;
    track(key, raw);
    const links = jobRefs.get(job.applicationId) ?? [];
    links.push(id); jobRefs.set(job.applicationId, links);
    if (job.applicationId === archive) {
      writes.push(set(key, JSON.stringify({ ...job, applicationId: keep })));
      changes.push({ action: "redirect job match", id });
    }
  }
  if (jobRefs.has(keep) && jobRefs.has(archive))
    throw Error("Applications link to separate job matches.");
  for (const {id, key, raw} of await entries("threads", "thread:")) {
    if (raw !== keep && raw !== archive) continue;
    track(key, raw);
    if (raw === archive) { writes.push(set(key, keep)); changes.push({ action: "redirect thread", id }); }
  }
  for (const {id, key, raw} of await entries("proposals", "proposal:")) {
    const p = JSON.parse(raw) as ProposedChange;
    if (![p.itemId, ...(p.candidateIds ?? [])].some(id => id === keep || id === archive)) continue;
    track(key, raw);
    if (p.itemId !== archive && !p.candidateIds?.includes(archive)) continue;
    if (p.itemId === archive) p.itemId = keep;
    if (p.candidateIds) p.candidateIds = [...new Set(p.candidateIds.map(id => id === archive ? keep : id))];
    writes.push(set(key, JSON.stringify(p))); changes.push({ action: "redirect proposal", id });
  }
  const plan = { version: 1, request, survivor: summary(a), redundant: summary(b), history, changes,
    survivorLastEventAt: survivor.lastEventAt,
    operations: ["retain original records and history", "soft archive redundant record", "write audit receipt"],
    revision: hash(revisions), writeDigest: hash(writes) };
  const fingerprint = hash(plan);
  return { plan, fingerprint, checks, writes };
}
type Plan = Awaited<ReturnType<typeof snapshot>>["plan"];
export async function previewMerge(request: MergeRequest) {
  const { plan, fingerprint, checks } = await snapshot(request);
  const db = adminDb(), key = planKey(fingerprint), raw = JSON.stringify(plan);
  const existing = await db.get(key);
  if (existing !== null && existing !== raw) throw Error("Fingerprint conflict.");
  if (!await db.compareWrite([...checks,get(key,existing)], existing ? [] : [set(key,raw), {kind:"index",key:"merge:plans",value:fingerprint,score:Date.now()}]))
    throw Error("Tracker changed during preview. Retry.");
  return { plan, fingerprint, reviewPath: "/admin/review/merges/" + fingerprint };
}
export async function mergeStatus(fp: string) {
  const db = adminDb(), raw = await db.get(planKey(fp));
  if (!raw) return { status: "missing" };
  const plan = JSON.parse(raw) as Plan;
  const state = JSON.parse(await db.get(stateKey(fp)) ?? '{"status":"pending"}');
  if (state.status !== "applied") {
    try { if ((await snapshot(plan.request)).fingerprint !== fp) return { status: "stale", plan }; }
    catch { return { status: "stale", plan }; }
  }
  return { ...state, plan };
}
export async function transitionMerge(fp: string, action: "approve" | "apply") {
  const db = adminDb(), key = stateKey(fp);
  const rawPlan = await db.get(planKey(fp)), rawState = await db.get(key);
  if (!rawPlan) return { status: "missing" };
  const state = JSON.parse(rawState ?? '{"status":"pending"}');
  if (state.status === "applied") return state;
  if (action === "apply" && state.status !== "approved") return { status: "approval-required" };
  const plan = JSON.parse(rawPlan) as Plan;
  let current;
  try { current = await snapshot(plan.request); } catch {
    const latest = JSON.parse(await db.get(key) ?? "{}");
    return latest.status === "applied" ? latest : { status: "stale" };
  }
  if (current.fingerprint !== fp) return { status: "stale" };
  if (action === "approve" && state.status === "approved") return state;
  const { keep, archive } = plan.request;
  const now = new Date().toISOString();
  const next = action === "approve" ? { status: "approved", approvedBy: "Admin", approvedAt: now, fingerprint: fp }
    : { ...state, status: "applied", appliedAt: now, keep, archive };
  const writes: Write[] = action === "approve" ? [] : [...current.writes,
    set("merge:original:" + fp, String(current.checks.find(c => c.key === "item:" + keep)?.value)),
    set("merge:archive:" + archive, fp), { kind:"remove", key:"items", value:archive },
    { kind:"index", key:"merge:sources:" + keep, value:archive }];
  const ok = await db.compareWrite([...current.checks, get(planKey(fp),rawPlan), get(key,rawState),
    get("merge:archive:" + archive,null), get("merge:archive:" + keep,null)], [...writes,set(key,JSON.stringify(next))]);
  if (ok) return next;
  const after = JSON.parse(await db.get(key) ?? "{}");
  return after.status === "applied" ? after : { status: "changed-retry" };
}
