import { noStore, oauthEnabled, origin, scopes } from "@/lib/career-agent/oauth";

export function GET() {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers: noStore });
  return Response.json({
    issuer: origin,
    authorization_endpoint: origin + "/api/career/oauth/authorize",
    token_endpoint: origin + "/api/career/oauth/token",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: scopes,
  }, { headers: noStore });
}
