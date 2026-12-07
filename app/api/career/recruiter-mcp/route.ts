import { serveCareerMcp } from "@/lib/career-agent/http";
import { recruiterScope } from "@/lib/career-agent/oauth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return serveCareerMcp(req, recruiterScope);
}
