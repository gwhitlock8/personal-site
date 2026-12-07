import { noStore, oauthEnabled, origin, recruiterResource, recruiterScope } from "@/lib/career-agent/oauth";

export function GET() {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers: noStore });
  return Response.json({
    resource: recruiterResource, authorization_servers: [origin], scopes_supported: [recruiterScope],
    bearer_methods_supported: ["header"],
  }, { headers: noStore });
}
