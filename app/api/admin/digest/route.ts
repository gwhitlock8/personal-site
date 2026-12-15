import { z } from "zod";
import { buildDigest, type VerifiedInterview } from "@/lib/admin/digest";
import { listJobs } from "@/lib/admin/job-scan";
import { listItems, listProposals } from "@/lib/admin/repo";
import { authorizedScript } from "@/lib/admin/script-auth";

// The weekday Digest, fetched by the Gmail Apps Script, which sends it from
// Gavin's Gmail. Returns { send: false } on quiet days.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.strictObject({
  interviews: z.array(z.strictObject({
    applicationId: z.string().trim().min(1).max(160),
    start: z.iso.datetime({ offset: true }),
    end: z.iso.datetime({ offset: true }),
  })).max(20),
});

async function digestResponse(req: Request, interviews: VerifiedInterview[] = []) {
  const [items, proposals, jobs] = await Promise.all([listItems(), listProposals(), listJobs()]);
  return Response.json(buildDigest(items, proposals, new URL(req.url).origin, new Date(), jobs, interviews), { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(req: Request) {
  if (!authorizedScript(req)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return digestResponse(req);
}

export async function POST(req: Request) {
  if (!authorizedScript(req)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const input = bodySchema.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Invalid interview evidence" }, { status: 400 });
  return digestResponse(req, input.data.interviews);
}
