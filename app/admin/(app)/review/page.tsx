import { requireAdmin } from "@/lib/admin/auth";
import { listItems, listProposals } from "@/lib/admin/repo";
import Link from "next/link";
import { adminDb } from "@/lib/admin/db";
import Proposals from "../Proposals";

export default async function Review() {
  await requireAdmin();
  const [proposals, items] = await Promise.all([listProposals(), listItems()]);
  const db = adminDb();
  const ids = await db.zrevAll("merge:plans");
  const plans = await db.mget(ids.map(id => "merge:plan:" + id));
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Review</h1>
      <p className="mt-1 text-sm text-slate">
        Changes suggested from your email. Nothing changes until you approve it.
      </p>
      {plans.length > 0 && <section className="mt-6"><h2 className="font-semibold">Merge plans</h2>
        {plans.map((raw,i) => {
          if (!raw) return null;
          const plan = JSON.parse(raw);
          return <Link className="block underline" key={ids[i]} href={"/admin/review/merges/" + ids[i]}>
            {plan.survivor.company} · {plan.survivor.role} · {ids[i].slice(0,12)}
          </Link>;
        })}
      </section>}
      <div className="mt-6">
        {proposals.length === 0 ? (
          <p className="text-slate">Nothing to review.</p>
        ) : (
          <Proposals proposals={proposals} items={new Map(items.map((i) => [i.id, i]))} />
        )}
      </div>
    </div>
  );
}
