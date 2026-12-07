import { after } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createHostedCareerServer } from "@/lib/career-agent/hosted";
import { noStore, oauthEnabled, origin, mergeScope, recruiterScope, scope, unseal } from "@/lib/career-agent/oauth";
import { flushCareerTracing } from "@/lib/tracing";

export async function serveCareerMcp(req: Request, permission: typeof scope | typeof recruiterScope | typeof mergeScope) {
  if (!oauthEnabled()) return new Response(null, { status: 404, headers: noStore });
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? unseal(auth.slice(7)) : null;
  if (token?.type !== "access" || token.permission !== permission) {
    const metadataPath = permission === mergeScope ? "/api/career/merge-mcp" : permission === recruiterScope ? "/api/career/recruiter-mcp" : "";
    return new Response(null, { status: 401, headers: {
      ...noStore, "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${metadataPath}", scope="${permission}"`,
    } });
  }
  const raw = await req.text();
  if (raw.length > 12_000) return new Response(null, { status: 413, headers: noStore });
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(raw);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const server = createHostedCareerServer(token.permission);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  after(async () => {
    await server.close();
    await flushCareerTracing();
  });
  return transport.handleRequest(req, { parsedBody });
}
