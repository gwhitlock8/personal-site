import Link from "next/link";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/auth";
import { mergeStatus, transitionMerge } from "@/lib/admin/merge";

export default async function MergeReview({params}: {params: Promise<{fingerprint:string}>}) {
  await requireAdmin();
  const { fingerprint } = await params;
  if (!/^[0-9a-f]{64}$/.test(fingerprint)) notFound();
  const state = await mergeStatus(fingerprint);
  if (!state.plan) notFound();
  async function approve() {
    "use server";
    await requireAdmin();
    await transitionMerge(fingerprint, "approve");
    revalidatePath("/admin/review/merges/" + fingerprint);
  }
  return <main className="max-w-2xl space-y-4">
    <h1 className="text-2xl font-semibold">Review tracker merge</h1>
    <dl className="space-y-2">
      <div>
        <dt className="font-semibold">Keep this record</dt>
        <dd><Link className="underline" href={"/admin/items/" + encodeURIComponent(state.plan.request.keep)}>
          {state.plan.survivor.company} · {state.plan.survivor.role} · {state.plan.survivor.kind}
        </Link></dd>
      </div>
      <div>
        <dt className="font-semibold">Archive as duplicate</dt>
        <dd><Link className="underline" href={"/admin/items/" + encodeURIComponent(state.plan.request.archive)}>
          {state.plan.redundant.company} · {state.plan.redundant.role} · {state.plan.redundant.kind}
        </Link></dd>
      </div>
    </dl>
    <p>Status · {state.status}</p>
    <details open><summary>Exact plan and fingerprint</summary><pre className="overflow-auto whitespace-pre-wrap break-all">{JSON.stringify({fingerprint,...state.plan},null,2)}</pre></details>
    {state.status === "pending" && <form action={approve}><button className="rounded border px-4 py-2">Approve this exact merge</button></form>}
  </main>;
}
