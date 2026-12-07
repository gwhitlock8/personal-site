import { randomBytes } from "node:crypto";
import { adminDb } from "@/lib/admin/db";
import { callback, challengeFor, clientId, noStore, oauthEnabled, resourceFor, mergeScope, recruiterScope, seal, unseal } from "@/lib/career-agent/oauth";

function oauthError(error: string) {
  return Response.json({ error }, { status: 400, headers: noStore });
}

export async function POST(req: Request) {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers: noStore });
  if (!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return oauthError("invalid_request");
  }
  const body = await req.text();
  if (body.length > 3500) return oauthError("invalid_request");
  const fields = new URLSearchParams(body);
  if (fields.get("client_id") !== clientId) return oauthError("invalid_client");
  if (fields.get("grant_type") === "refresh_token") {
    const refresh = unseal(fields.get("refresh_token"));
    if (refresh?.type !== "refresh" || (fields.has("resource") && fields.get("resource") !== resourceFor(refresh.permission))) {
      return oauthError("invalid_grant");
    }
    const remaining = Math.max(1, Math.ceil((refresh.exp - Date.now()) / 1000));
    if (await adminDb().incr(`career:oauth:used:${refresh.nonce}`, remaining) !== 1) return oauthError("invalid_grant");
    return issue(refresh.permission, refresh.exp);
  }
  const verifier = fields.get("code_verifier");
  if (fields.get("client_id") !== clientId || fields.get("redirect_uri") !== callback
    || fields.get("grant_type") !== "authorization_code"
    || !verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return oauthError("invalid_request");

  const code = unseal(fields.get("code"));
  if (code?.type !== "code" || fields.get("resource") !== resourceFor(code.permission) || challengeFor(verifier) !== code.challenge) return oauthError("invalid_grant");
  if (await adminDb().incr(`career:oauth:used:${code.nonce}`, 180) !== 1) return oauthError("invalid_grant");

  return issue(code.permission, Date.now() + 30 * 86_400_000);
}

function issue(permission: "career:propose" | typeof recruiterScope | typeof mergeScope, sessionExpiry: number) {
  const exp = Math.min(Date.now() + 3600_000, sessionExpiry);
  return Response.json({
    access_token: seal({ type: "access", nonce: randomBytes(32).toString("base64url"), exp, permission }),
    token_type: "Bearer", expires_in: Math.floor((exp - Date.now()) / 1000), scope: permission,
    ...(permission !== "career:propose" ? {
      refresh_token: seal({ type: "refresh", nonce: randomBytes(32).toString("base64url"), exp: sessionExpiry, permission }),
    } : {}),
  }, { headers: noStore });
}
