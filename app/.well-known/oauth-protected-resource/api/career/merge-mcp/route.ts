import { noStore, oauthEnabled, origin, mergeResource, mergeScope } from "@/lib/career-agent/oauth";

export function GET() {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers: noStore });
  return Response.json({
    resource: mergeResource, authorization_servers: [origin], scopes_supported: [mergeScope],
    bearer_methods_supported: ["header"],
  }, { headers: noStore });
}
