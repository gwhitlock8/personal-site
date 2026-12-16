import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { previewMerge } from "@/lib/admin/merge";
import type { Item } from "@/lib/admin/pipeline";
import { getItem, listItems } from "@/lib/admin/repo";
import { button, field, label } from "../../../ui";

function keepCandidates(duplicate: Item, items: Item[]) {
  const company = duplicate.company.trim().toLowerCase();
  return items.filter((item) =>
    item.id !== duplicate.id &&
    item.company.trim().toLowerCase() === company &&
    (duplicate.kind === "opportunity" || item.kind === "application")
  );
}

export default async function DuplicatePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; keep?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const duplicate = await getItem(id);
  if (!duplicate) notFound();
  const candidates = keepCandidates(duplicate, await listItems());
  const sp = await searchParams;
  const recordPath = `/admin/items/${encodeURIComponent(id)}`;

  async function prepareMerge(form: FormData) {
    "use server";
    await requireAdmin();
    const archive = await getItem(id);
    if (!archive) notFound();
    const keep = keepCandidates(archive, await listItems()).find((item) => item.id === form.get("keep"));
    if (!keep) redirect(`${recordPath}/duplicate?error=selection`);

    let reviewPath: string;
    try {
      ({ reviewPath } = await previewMerge({ keep: keep.id, archive: archive.id, crossType: keep.kind !== archive.kind }));
    } catch {
      redirect(`${recordPath}/duplicate?error=preview&keep=${encodeURIComponent(keep.id)}`);
    }
    redirect(reviewPath);
  }

  return (
    <div className="max-w-2xl space-y-4">
      <Link href={recordPath} className="text-sm text-slate hover:text-ink">← Back to record</Link>
      <h1 className="text-2xl font-semibold">Mark as duplicate</h1>
      <p>Archive as duplicate after approval <strong>{duplicate.company} · {duplicate.role} · {duplicate.kind}</strong></p>
      {sp.error && <p role="alert" className="text-rose-700">
        {sp.error === "selection" ? "Choose an active record to keep." : "A merge plan could not be created. Check that both records refer to the same posting and try again."}
      </p>}
      {candidates.length ? (
        <form action={prepareMerge} className="space-y-4">
          <label className={label}>
            Record to keep
            <select name="keep" required defaultValue={sp.keep ?? ""} className={field}>
              <option value="" disabled>Select a record</option>
              {candidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.role} · {item.kind === "application" ? `Application · ${item.stage} · Applied ${item.appliedOn}` : `Opportunity · ${item.status}`} · {item.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <button className={button}>Review merge</button>
        </form>
      ) : <p>No eligible records from {duplicate.company} are available to keep.</p>}
    </div>
  );
}
