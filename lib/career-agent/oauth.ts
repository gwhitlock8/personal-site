import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const origin = "https://www.gavinwhitlock.com";
export const resource = origin + "/api/career/mcp";
export const scope = "career:propose";
export const recruiterScope = "career:recruiter-proposals";
export const mergeScope = "career:merge";
export const mergeResource = origin + "/api/career/merge-mcp";
export const recruiterResource = origin + "/api/career/recruiter-mcp";
export function resourceFor(permission: string) {
  return permission === mergeScope ? mergeResource : permission === recruiterScope ? recruiterResource : resource;
}
export const scopes = [scope, recruiterScope, mergeScope] as const;
const permission = z.enum(scopes);

export function requestedScope(value?: string | null) {
  const list = value?.trim().split(/\s+/) ?? [scope];
  if (list.some((part) => !permission.safeParse(part).success)) return null;
  if (list.includes(mergeScope)) return list.length === 1 ? mergeScope : null;
  return list.includes(recruiterScope) ? recruiterScope : scope;
}
export const clientId = "https://chatgpt.com/oauth/client.json";
export const callback = "https://chatgpt.com/connector_platform_oauth_redirect";

const nonce = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const claims = z.discriminatedUnion("type", [
  z.object({ type: z.literal("code"), exp: z.number(), nonce, challenge: nonce, permission: permission.default(scope) }),
  z.object({ type: z.literal("access"), exp: z.number(), nonce, permission: permission.default(scope) }),
  z.object({ type: z.literal("refresh"), exp: z.number(), nonce, permission: z.enum([recruiterScope, mergeScope]) }),
]);

export const authorizationParams = z.object({
  client_id: z.literal(clientId),
  redirect_uri: z.literal(callback),
  response_type: z.literal("code"),
  code_challenge_method: z.literal("S256"),
  code_challenge: nonce,
  state: z.string().min(1).max(500),
  resource: z.enum([resource, recruiterResource, mergeResource]),
  scope: z.string().max(120).refine((value) => requestedScope(value) !== null).optional(),
}).refine((params) => resourceFor(requestedScope(params.scope) ?? scope) === params.resource);

export function oauthEnabled() {
  return (process.env.CAREER_OAUTH_SECRET?.length ?? 0) >= 32;
}

function signature(payload: string) {
  const secret = process.env.CAREER_OAUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Career OAuth disabled");
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function seal(value: z.infer<typeof claims>) {
  const payload = Buffer.from(JSON.stringify({ ...value, resource: resourceFor(value.permission), scope: value.permission })).toString("base64url");
  return payload + "." + signature(payload);
}

export function unseal(token: string | null) {
  if (!oauthEnabled() || !token || token.length > 1500) return null;
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    const claim = claims.parse(data);
    if (data.resource !== resourceFor(claim.permission)) return null;
    return data.scope === claim.permission && claim.exp > Date.now() ? claim : null;
  } catch {
    return null;
  }
}

export function challengeFor(verifier: string) {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

export const noStore = { "Cache-Control": "no-store" };
