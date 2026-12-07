import { noStore, oauthEnabled, origin, resource, scope } from "@/lib/career-agent/oauth";

export function GET() {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers: noStore });
  return Response.json({
    resource, authorization_servers: [origin], scopes_supported: [scope],
    bearer_methods_supported: ["header"],
  }, { headers: noStore });
}
