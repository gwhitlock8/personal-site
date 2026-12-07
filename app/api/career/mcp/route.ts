import { serveCareerMcp } from "@/lib/career-agent/http";
import { scope } from "@/lib/career-agent/oauth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return serveCareerMcp(req, scope);
}
