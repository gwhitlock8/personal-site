import { saveItem } from "../admin/repo";

export async function seedCareerDemo() {
  // Redis credentials take precedence over ADMIN_STORE in the tracker.
  // Strip them before the first repository call so this demo only uses fixtures.
  for (const key of [
    "ADMIN_KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "KV_REST_API_URL",
    "ADMIN_KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN",
  ]) delete process.env[key];
  process.env.ADMIN_STORE = "memory";

  const now = new Date().toISOString();
  await saveItem({
    id: "example-application", company: "Example Co", role: "Solutions Architect", kind: "application",
    stage: "Recruiter Screen", source: "manual", appliedOn: now.slice(0, 10),
    createdAt: now, updatedAt: now, lastEventAt: now, notes: "Original application note",
  });
}
