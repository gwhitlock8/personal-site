// Offline tests for the admin: authenticator codes, passwords, sessions and
// follow-up rules. No keys or database needed.
//   npm test

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { base32Decode, base32Encode, hotp, newTotpSecret, totpCounter, verifyTotp } from "../lib/admin/totp";
import { hashPassword, signSession, verifyPassword, verifySession } from "../lib/admin/crypto";
import { businessDaysBetween, followUp, type Application, type Opportunity } from "../lib/admin/pipeline";

function ok(name: string, fn: () => void) {
  fn();
  console.log(`ok  ${name}`);
}

// ---- TOTP (RFC 6238 SHA-1 test vectors, 8 digits) ----
ok("RFC 6238 test vectors", () => {
  const secret = Buffer.from("12345678901234567890");
  assert.equal(hotp(secret, totpCounter(59_000), 8), "94287082");
  assert.equal(hotp(secret, totpCounter(1_111_111_109_000), 8), "07081804");
  assert.equal(hotp(secret, totpCounter(2_000_000_000_000), 8), "69279037");
});

ok("base32 round trip", () => {
  const buf = Buffer.from("12345678901234567890");
  assert.equal(base32Encode(buf), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.deepEqual(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq"), buf);
});

ok("verifyTotp accepts current and adjacent steps, rejects others", () => {
  const secret = newTotpSecret();
  const now = 1_800_000_000_000;
  const step = totpCounter(now);
  const code = (s: number) => hotp(base32Decode(secret), s);
  assert.equal(verifyTotp(secret, code(step), now), step);
  assert.equal(verifyTotp(secret, code(step - 1), now), step - 1);
  assert.equal(verifyTotp(secret, code(step + 1), now), step + 1);
  assert.equal(verifyTotp(secret, code(step - 3), now), null);
  assert.equal(verifyTotp(secret, "12345", now), null);
  assert.equal(verifyTotp(secret, "abcdef", now), null);
});

// ---- Passwords ----
ok("password hash verifies and rejects", () => {
  const h = hashPassword("correct horse battery");
  assert.ok(h.startsWith("scrypt:") && !h.includes("$"));
  assert.ok(verifyPassword("correct horse battery", h));
  assert.ok(!verifyPassword("correct horse batterY", h));
  assert.ok(!verifyPassword("anything", "garbage"));
});

// ---- Sessions ----
ok("session tokens: valid, expired, tampered, wrong key", () => {
  const key = "k".repeat(40);
  const now = 1_800_000_000_000;
  const token = signSession(key, now);
  assert.ok(verifySession(token, key, now + 1000));
  assert.ok(!verifySession(token, key, now + 31 * 86_400_000));
  assert.ok(!verifySession(token, "x".repeat(40), now));
  const [p, s] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ exp: now * 10 })).toString("base64url");
  assert.ok(!verifySession(`${forged}.${s}`, key, now));
  assert.ok(!verifySession(`${p}.`, key, now));
  assert.ok(!verifySession(undefined, key, now));
});

// ---- Follow-up rules ----
const base = { company: "Acme", role: "SE", createdAt: "", updatedAt: "" };
const app = (stage: Application["stage"], lastEventAt: string): Application => ({
  ...base, id: "a", kind: "application", stage, appliedOn: "2026-11-01", source: "manual", lastEventAt,
});
const opp = (lastEventAt: string, status: Opportunity["status"] = "open"): Opportunity => ({
  ...base, id: "o", kind: "opportunity", status, lastEventAt,
});

ok("business days skip weekends", () => {
  // Fri Nov 20 2026 -> Tue Nov 24 2026 = Mon, Tue = 2
  assert.equal(businessDaysBetween(new Date("2026-11-20T15:00:00Z"), new Date("2026-11-24T15:00:00Z")), 2);
  assert.equal(businessDaysBetween(new Date("2026-11-21T15:00:00Z"), new Date("2026-11-22T15:00:00Z")), 0);
});

ok("Applied: 7 days nudge, 30 days suggest closing", () => {
  const now = new Date("2026-11-21T15:00:00Z");
  assert.equal(followUp(app("Applied", "2026-11-16T15:00:00Z"), now), null);
  assert.match(followUp(app("Applied", "2026-11-14T15:00:00Z"), now)!.reason, /7 days/);
  assert.ok(followUp(app("Applied", "2026-10-20T15:00:00Z"), now)!.suggestClose);
});

ok("interview Stages: 4 business days", () => {
  const now = new Date("2026-11-24T15:00:00Z"); // Tuesday
  assert.equal(followUp(app("Recruiter Screen", "2026-11-19T15:00:00Z"), now), null); // Thu -> Tue = 3
  assert.ok(followUp(app("Demo", "2026-11-18T15:00:00Z"), now)); // Wed -> Tue = 4
});

ok("open Opportunity: 2 business days; end states never due", () => {
  const now = new Date("2026-11-24T15:00:00Z");
  assert.ok(followUp(opp("2026-11-20T15:00:00Z"), now));
  assert.equal(followUp(opp("2026-11-23T15:00:00Z"), now), null);
  assert.equal(followUp(opp("2026-11-01T15:00:00Z", "declined"), now), null);
  assert.equal(followUp(app("Rejected", "2026-01-01T00:00:00Z"), now), null);
  assert.equal(followUp(app("Offer", "2026-01-01T00:00:00Z"), now), null);
});

// ---- Email matching ----
import { companiesMatch, domainLabel, emailDomain, isForwardMove, matchEmail, normalizeCompany, roleSimilarity } from "../lib/admin/matching";

ok("email domains and company names", () => {
  assert.equal(emailDomain("Jane Doe <jane@mail.rox.com>"), "mail.rox.com");
  assert.equal(emailDomain("no-reply@ashbyhq.com"), "ashbyhq.com");
  assert.equal(domainLabel("mail.rox.com"), "rox");
  assert.equal(domainLabel("acme.co.uk"), "acme");
  assert.equal(normalizeCompany("Rox Data Corp."), "roxdata");
  assert.ok(companiesMatch("Rox", "Rox Data Corp"));
  assert.ok(!companiesMatch("Ro", "Rox"));
  assert.ok(!companiesMatch("Box", "Rox"));
  assert.ok(roleSimilarity("Solutions Engineer (Austin)", "Solutions Engineer") === 1);
  assert.ok(roleSimilarity("Account Executive", "Solutions Engineer") === 0);
});

ok("Stage proposals only move forward", () => {
  assert.ok(isForwardMove("Applied", "Recruiter Screen"));
  assert.ok(isForwardMove("Demo", "Rejected"));
  assert.ok(!isForwardMove("Technical", "Recruiter Screen"));
  assert.ok(!isForwardMove("Rejected", "Applied"));
  assert.ok(!isForwardMove("Applied", "Applied"));
});

const t = "2026-11-01T00:00:00Z";
const rox = { ...app("Applied", t), id: "rox", company: "Rox", role: "Solutions Engineer (Austin)" };
const roxAe = { ...app("Applied", t), id: "rox-ae", company: "Rox", role: "Account Executive" };
const acme = { ...opp(t), id: "acme", company: "Acme AI", role: "Sales Engineer", contact: "Sam <sam@acme.ai>" };

ok("matchEmail: company, domain, role, ambiguity", () => {
  const items = [rox, acme];
  let m = matchEmail(items, { company: "Rox Data Corp", role: "", fromAddress: "no-reply@ashbyhq.com" });
  assert.equal(m.type === "match" && m.item.id, "rox");
  m = matchEmail(items, { company: "", role: "", fromAddress: "Sam <sam@acme.ai>" });
  assert.equal(m.type === "match" && m.item.id, "acme");
  m = matchEmail(items, { company: "Unknown", role: "", fromAddress: "x@gmail.com" });
  assert.equal(m.type, "none");
  m = matchEmail([rox, roxAe], { company: "Rox", role: "Solutions Engineer", fromAddress: "a@rox.com" });
  assert.equal(m.type === "match" && m.item.id, "rox");
  m = matchEmail([rox, roxAe], { company: "Rox", role: "", fromAddress: "a@rox.com" });
  assert.equal(m.type, "ambiguous");
});

// ---- Ingest flow (in-memory store, stand-in classifier) ----
process.env.ADMIN_STORE = "memory";
const { ingestEmail } = await import("../lib/admin/ingest");
const repo = await import("../lib/admin/repo");
type C = import("../lib/admin/classify").Classification;
const classifier = (c: Partial<C>) => async () => ({ category: "other-job-related", company: "", role: "", stage: "none", summary: "s", ...c }) as C;
const email = (id: string, over: Partial<import("../lib/admin/pipeline").EmailRef> = {}) => ({
  messageId: id.padEnd(12, "0"), threadId: `t${id}`.padEnd(12, "0"), from: "no-reply@ashbyhq.com", subject: "Subject",
  date: "2026-11-10T15:00:00.000Z", snippet: "snippet", direction: "in" as const, link: "https://mail.google.com/x", ...over,
});

const results: string[] = [];
// 1. confirmation with no match -> creates an Application
results.push(await ingestEmail(email("a1"), classifier({ category: "application-confirmation", company: "Rox Data Corp", role: "Solutions Engineer", stage: "Applied", summary: "Thanks for applying" })));
// 2. same message again -> duplicate
results.push(await ingestEmail(email("a1"), classifier({})));
// 3. same thread, scheduling -> Event + Stage proposal
results.push(await ingestEmail(email("a2", { threadId: email("a1").threadId, date: "2026-11-12T15:00:00.000Z" }), classifier({ category: "scheduling", stage: "Recruiter Screen", summary: "Recruiter call booked" })));
// 4. Gavin's reply in that thread -> Event, no classifier call
results.push(await ingestEmail(email("a3", { threadId: email("a1").threadId, direction: "out", date: "2026-11-12T16:00:00.000Z" }), async () => { throw new Error("should not classify"); }));
// 5. outgoing mail outside tracked threads -> ignored
results.push(await ingestEmail(email("a4", { direction: "out" }), async () => { throw new Error("should not classify"); }));
// 6. newsletter -> ignored
results.push(await ingestEmail(email("a5"), classifier({ category: "not-job-related" })));
// 7. recruiter outreach, unknown company -> new-opportunity proposal
results.push(await ingestEmail(email("a6", { from: "Pat <pat@newco.ai>" }), classifier({ category: "recruiter-outreach", company: "NewCo", role: "Solutions Engineer" })));
// 8. classifier error -> throws, not marked seen
let threw = false;
try { await ingestEmail(email("a7"), async () => { throw new Error("model down"); }); } catch { threw = true; }

ok("ingest flow outcomes", () => {
  assert.deepEqual(results, ["created-application", "duplicate", "proposed", "attached", "ignored", "ignored", "proposed"]);
  assert.ok(threw);
});

const items = await repo.listItems();
const created = items.find((i) => i.company === "Rox Data Corp")!;
const events = await repo.listEvents(created.id);
const proposals = await repo.listProposals();
const seen7 = await repo.wasSeen(email("a7").messageId);

ok("ingest flow state", () => {
  assert.equal(items.length, 1);
  assert.equal(created.kind === "application" && created.stage, "Applied"); // stage NOT changed without approval
  assert.equal(events.length, 3); // created + scheduling email + reply
  assert.equal(created.lastEventAt, "2026-11-12T16:00:00.000Z");
  assert.deepEqual(proposals.map((p) => p.kind).sort(), ["new-opportunity", "stage"]);
  assert.equal(proposals.find((p) => p.kind === "stage")!.stage, "Recruiter Screen");
  assert.ok(!seen7); // retried next run
});

// ---- Model budget and rate limits ----
import http from "node:http";
import type { AddressInfo } from "node:net";
const { budgetedClassify, RateLimited } = await import("../lib/admin/ingest");

// Budget: capped per minute; test with a cap of 2 (retry once if the test straddles a minute boundary).
process.env.ADMIN_MODEL_RPM = "2";
let budget: boolean[] = [];
for (let attempt = 0; attempt < 2; attempt++) {
  const minute = Math.floor(Date.now() / 60_000);
  budget = [await repo.takeModelBudget(), await repo.takeModelBudget(), await repo.takeModelBudget()];
  if (Math.floor(Date.now() / 60_000) === minute) break;
}
ok("model budget enforces ADMIN_MODEL_RPM", () => assert.deepEqual(budget, [true, true, false]));

// A 429 from Moonshot becomes RateLimited ("deferred"), not an error.
const { adminDb } = await import("../lib/admin/db");
await adminDb().del(`model-budget:${Math.floor(Date.now() / 60_000)}`); // fresh budget for this test
const limiter = http.createServer((_req, res) => {
  res.writeHead(429, { "Content-Type": "application/json", "retry-after": "1" });
  res.end(JSON.stringify({ error: { message: "request reached organization max RPM: 3", type: "rate_limit_reached_error" } }));
});
await new Promise<void>((r) => limiter.listen(0, r));
process.env.MOONSHOT_BASE_URL = `http://127.0.0.1:${(limiter.address() as AddressInfo).port}/v1`;
process.env.MOONSHOT_API_KEY = "test-key";
let limitedErr: unknown;
try { await budgetedClassify(email("r1")); } catch (e) { limitedErr = e; }
limiter.close();
ok("Moonshot 429 becomes RateLimited", () => assert.ok(limitedErr instanceof RateLimited, String(limitedErr)));

// ---- Digest ----
import { buildDigest } from "../lib/admin/digest";

const dNow = new Date("2026-11-24T13:30:00Z"); // Tuesday 7:30 a.m. Central
const fresh = { ...app("Applied", "2026-11-23T15:00:00Z"), id: "fresh", company: "Fresh Co", role: "SE" };
const stale = { ...app("Applied", "2026-11-14T15:00:00Z"), id: "stale", company: "Stale <Co> & Sons", role: "SE" };
const interview = { ...app("Demo", "2026-11-17T15:00:00Z"), id: "demo", company: "Demo AI", role: "Solutions Engineer" };
const old = { ...app("Applied", "2026-10-01T15:00:00Z"), id: "old", company: "Old Inc", role: "SE" };
const sampleEmail = { messageId: "m", threadId: "t", from: "x", subject: "Hi", date: "2026-11-23T15:00:00Z", snippet: "", direction: "in" as const, link: "https://mail.google.com/x" };

ok("Digest: quiet day sends nothing", () => {
  const d = buildDigest([fresh], [], "https://example.com", dNow);
  assert.equal(d.send, false);
  assert.deepEqual(d.counts, { followUps: 0, proposals: 0, jobMatches: 0 });
});

ok("Digest: subject, ordering, links, escaping", () => {
  const proposals = [{ id: "p", createdAt: "", kind: "stage" as const, itemId: "demo", stage: "Final" as const, email: sampleEmail, reason: "r" }];
  const d = buildDigest([fresh, stale, interview, old], proposals, "https://example.com/", dNow);
  assert.equal(d.send, true);
  assert.equal(d.subject, "Job search: 3 follow-ups, 1 change to review");
  const order = ["Demo AI", "Stale", "Old Inc"].map((n) => d.text.indexOf(n));
  assert.ok(order[0] < order[1] && order[1] < order[2], d.text);
  assert.ok(d.text.includes("https://example.com/admin/items/demo"));
  assert.ok(d.text.includes("Demo AI · Solutions Engineer: move to Final"));
  assert.ok(d.html.includes("Stale &lt;Co&gt; &amp; Sons") && !d.html.includes("<Co>"));
  assert.ok(d.text.includes("4 active Applications (3 Applied, 1 Demo), 0 open Opportunities."));
});

const friday = new Date("2026-12-11T13:37:00Z");
const dueScreen = { ...app("Recruiter Screen", "2026-12-07T16:30:00Z"), id: "booked", company: "Example Analytics", role: "Solutions Engineer" };
const confirmed = { applicationId: dueScreen.id, start: "2026-12-15T10:30:00-06:00", end: "2026-12-15T11:00:00-06:00" };

ok("Digest: exact accepted-booking evidence pauses outreach without changing stage", () => {
  const before = structuredClone(dueScreen);
  const build = (evidence = [confirmed], items: Application[] = [dueScreen], at = friday) =>
    buildDigest(items, [], "https://example.com", at, [], evidence);
  assert.equal(build().counts.followUps, 0);
  assert.equal(build().send, false);
  assert.equal(build([]).counts.followUps, 1);
  assert.equal(build([{ ...confirmed, applicationId: "unknown-application" }]).counts.followUps, 1);
  const other = { ...dueScreen, id: "different-requisition" };
  const digest = build([confirmed], [dueScreen, other]);
  assert.equal(digest.counts.followUps, 1);
  assert.match(digest.text, /\/admin\/items\/different-requisition/);
  assert.doesNotMatch(digest.text, /\/admin\/items\/booked/);
  assert.equal(build([confirmed], [dueScreen], new Date(confirmed.end)).counts.followUps, 1);
  assert.deepEqual(dueScreen, before);
});

ok("Digest: an interview attached to a closed requisition never suppresses another requisition", () => {
  const original: Application = { ...dueScreen, stage: "Withdrawn" };
  const other: Application = { ...dueScreen, id: "another-requisition" };
  const evidence = confirmed;
  const digest = buildDigest([original, other], [], "https://example.com", friday, [], [evidence]);
  assert.equal(digest.counts.followUps, 1);
});

ok("Digest: a recent receipt keeps Technical quiet and Withdrawn never chases", () => {
  assert.equal(buildDigest([
    app("Technical", "2026-12-09T14:54:00Z"),
    { ...app("Withdrawn", "2026-12-02T14:00:00Z"), id: "withdrawn" },
  ], [], "https://example.com", friday).send, false);
});

ok("Apps Script preview: latest accepted revision only, no Calendar identifiers or email sends", () => {
  const uid = "test-calendar-event@example.com";
  const booked = {
    iCalUID: uid, status: "confirmed", sequence: 2, updated: "2026-12-08T14:30:00Z",
    start: { dateTime: confirmed.start }, end: { dateTime: confirmed.end },
    attendees: [{ self: true, responseStatus: "accepted", email: "private@example.com" }],
    description: "Private", hangoutLink: "https://example.com/private",
  };
  const old = { ...booked, sequence: 1, start: { dateTime: "2026-12-22T10:30:00-06:00" }, end: { dateTime: "2026-12-22T11:00:00-06:00" } };
  const binding = { applicationId: confirmed.applicationId, iCalUID: uid };
  const script = readFileSync(new URL("./gmail-sync.gs", import.meta.url), "utf8");
  function preview(events: unknown[], bindings = [binding]) {
    const calls: Array<{ method: string; body: string | undefined }> = [];
    runInNewContext(script + "\npreviewDigest();", {
      PropertiesService: { getScriptProperties: () => ({ getProperty: (key: string) => ({
        INGEST_SECRET: "offline-only", SITE_URL: "https://example.com", DIGEST_INTERVIEW_BINDINGS: JSON.stringify(bindings),
      })[key], setProperty: () => assert.fail("preview wrote a property") }) },
      Calendar: { Events: { list: (calendar: string, query: { showDeleted: boolean; iCalUID: string }) => {
        assert.equal(calendar, "primary");
        assert.equal(query.showDeleted, true);
        assert.equal(query.iCalUID, uid);
        return { items: events };
      } } },
      UrlFetchApp: { fetch: (url: string, options: { method: string; payload?: string }) => {
        assert.equal(url, "https://example.com/api/admin/digest");
        calls.push({ method: options.method, body: options.payload });
        return { getResponseCode: () => 200, getContentText: () => '{"send":false}' };
      } },
      Logger: { log() {} },
      GmailApp: { sendEmail: () => assert.fail("preview sent email") },
    });
    return calls;
  }
  assert.deepEqual(preview([old, booked]), [{ method: "post", body: JSON.stringify({ interviews: [confirmed] }) }]);
  assert.deepEqual(preview([old, booked, { ...booked, status: "cancelled", updated: "2026-12-08T14:31:00Z" }]), [{ method: "get", body: undefined }]);
  assert.deepEqual(preview([old, { ...booked, attendees: [{ self: true, responseStatus: "needsAction" }] }]), [{ method: "get", body: undefined }]);
  assert.deepEqual(preview([booked], [binding, { ...binding, applicationId: "different-requisition" }]), [{ method: "get", body: undefined }]);
});

// Use the actual route with the in-memory admin store, not production data.
const digestRoute = await import("../app/api/admin/digest/route");
process.env.ADMIN_INGEST_SECRET = "offline-digest-test-only".padEnd(40, "-");
const dueRouteApplication = { ...dueScreen, lastEventAt: new Date(Date.now() - 14 * 86_400_000).toISOString() };
await repo.saveItem(dueRouteApplication);
const auth = { Authorization: `Bearer ${process.env.ADMIN_INGEST_SECRET}` };
const digestUrl = "https://example.com/api/admin/digest";
const futureStart = new Date(Date.now() + 7 * 86_400_000);
const routeEvidence = { ...confirmed, start: futureStart.toISOString(), end: new Date(+futureStart + 1_800_000).toISOString() };
const request = (body: unknown, headers: Record<string, string> = auth) =>
  new Request(digestUrl, { method: "POST", headers, body: JSON.stringify(body) });
const original = await digestRoute.GET(new Request(digestUrl, { headers: auth }));
const preview = await digestRoute.POST(request({ interviews: [routeEvidence] }));
const malformed = await digestRoute.POST(request({ interviews: [{ ...routeEvidence, start: "2026-12-15T10:30:00" }] }));
const noAuth = await digestRoute.POST(request({ interviews: [routeEvidence] }, {}));
const legacyEvidence = await digestRoute.POST(request({ interviews: [{
  company: dueScreen.company, role: dueScreen.role, start: routeEvidence.start, end: routeEvidence.end,
}] }));
const beforeResult = await original.json();
const previewResult = await preview.json();
const readBack = await repo.getItem(dueScreen.id);

ok("Digest route: authenticated preview is read-only; invalid or anonymous evidence is rejected", () => {
  assert.equal(original.status, 200);
  assert.equal(preview.status, 200);
  assert.match(beforeResult.text, /Example Analytics · Solutions Engineer:/);
  assert.doesNotMatch(previewResult.text ?? "", /Example Analytics · Solutions Engineer:/);
  assert.equal(previewResult.counts.followUps, beforeResult.counts.followUps - 1);
  assert.equal(malformed.status, 400);
  assert.equal(noAuth.status, 401);
  assert.equal(legacyEvidence.status, 400);
  assert.equal(preview.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(readBack, dueRouteApplication);
});

console.log("\nAll admin tests passed.");
