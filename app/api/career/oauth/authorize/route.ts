import { seedHostedCareerDemo } from "@/lib/career-agent/hosted";
import { randomBytes } from "node:crypto";
import { isAdmin } from "@/lib/admin/auth";
import { authorizationParams, callback, noStore, oauthEnabled, origin, mergeScope, recruiterScope, requestedScope, scope, seal } from "@/lib/career-agent/oauth";

const headers = {
  ...noStore,
  "Content-Security-Policy": "default-src 'none'; form-action 'self' https://chatgpt.com; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "same-origin",
  "Content-Type": "text/html; charset=utf-8",
};

function requestParams(req: Request) {
  return authorizationParams.safeParse(Object.fromEntries(new URL(req.url).searchParams));
}

export async function GET(req: Request) {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers });
  const parsed = requestParams(req);
  if (!parsed.success) return new Response("Invalid authorization request.", { status: 400, headers });
  if (!(await isAdmin())) {
    return new Response('<h1>Sign in to Admin</h1><p><a href="/admin/login" target="_blank" rel="noopener noreferrer">Sign in in a new tab</a>, then return here and reload.</p>', { headers });
  }
  const real = requestedScope(parsed.data.scope) === recruiterScope;
  const description = requestedScope(parsed.data.scope) === mergeScope
    ? "Allow ChatGPT to read tracker records and history metadata, preview merges, and apply exact merges you approve in Admin."
    : real
    ? "Allow ChatGPT to submit recruiter email evidence to match real applications and queue stage proposals. Only Admin can apply a proposal. This connection expires after 30 days."
    : "Allow ChatGPT to read the synthetic Career Ops application and queue interview proposals. Only Admin can apply a proposal.";
  return new Response(`<h1>Connect Career Ops</h1><p>${description}</p><form method="post"><button>Authorize Career Ops</button></form>`, { headers });
}

export async function POST(req: Request) {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers });
  if (req.headers.get("origin") !== origin || !(await isAdmin())) {
    return new Response("Sign in and authorize from this site.", { status: 403, headers });
  }
  const parsed = requestParams(req);
  if (!parsed.success) return new Response("Invalid authorization request.", { status: 400, headers });
  const permission = requestedScope(parsed.data.scope) ?? scope;
  if (permission === scope) await seedHostedCareerDemo();
  const redirect = new URL(callback);
  redirect.searchParams.set("state", parsed.data.state);
  redirect.searchParams.set("iss", origin);
  redirect.searchParams.set("code", seal({
    type: "code", nonce: randomBytes(32).toString("base64url"),
    permission, challenge: parsed.data.code_challenge, exp: Date.now() + 120_000,
  }));
  return new Response(null, { status: 303, headers: { ...headers, Location: redirect.href } });
}
