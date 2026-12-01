// Chat and Fit Check must not share one rate-limit counter. Found in an
// end-to-end test on production: five chat messages locked a visitor out of the
// fit check for ten minutes. Runs against a fake Upstash REST server.
import http from "node:http";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";

const counts = new Map<string, number>();
// Upstash's client sends either one command or a pipeline (an array of commands).
function run([cmd, key]: string[]) {
  if (String(cmd).toLowerCase() !== "incr") return { result: 1 };
  const n = (counts.get(key) ?? 0) + 1;
  counts.set(key, n);
  return { result: n };
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const parsed = JSON.parse(body);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(Array.isArray(parsed[0]) ? parsed.map(run) : run(parsed)));
  });
});
await new Promise<void>((r) => server.listen(0, r));
process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.UPSTASH_REDIS_REST_TOKEN = "test";

const chat = (await import("../app/api/chat/route")).POST;
const fit = (await import("../app/api/fit/route")).POST;
const post = (body: string) => new Request("http://localhost/api", { method: "POST", body, headers: { "x-forwarded-for": "1.2.3.4" } });

// Six chat requests with a bad body: each passes the limiter, then fails validation with 400.
for (let i = 0; i < 6; i++) assert.equal((await chat(post("not json"))).status, 400);
const afterChat = await fit(post("{}"));
assert.equal(afterChat.status, 400, "a visitor who has chatted can still use the fit check");
console.log("ok  fit check is not locked out by chat messages");

// The fit check still has its own, lower limit of 5.
for (let i = 0; i < 4; i++) assert.equal((await fit(post("{}"))).status, 400);
assert.equal((await fit(post("{}"))).status, 429, "sixth fit check in the window is limited");
console.log("ok  fit check keeps its own limit of 5");

// Gavin asked to drop the claim that his DEX integration was released on the ServiceNow Store.
for (const f of ["content/career-notes.md", "content/profile.md", "content/skills.md", "lib/profile.ts", "lib/resume/base.ts"]) {
  assert.ok(!/(released|release|published)\b[^.]{0,40}\b(on|in) the (ServiceNow )?Store/i.test(readFileSync(f, "utf8")), `${f} must not claim a ServiceNow Store release`);
}
console.log("ok  no file claims the DEX integration reached the ServiceNow Store");

// The knowledge base must not carry the old retention figure.
for (const f of ["content/profile.md", "content/career-notes.md", "content/skills.md"]) {
  assert.ok(!/(?<!above )100% net revenue retention/i.test(readFileSync(f, "utf8")), `${f} should say above 100%`);
}
console.log("ok  knowledge files say net revenue retention is above 100%");

server.close();
console.log("\nAll limit tests passed.");
process.exit(0);
