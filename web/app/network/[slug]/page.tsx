import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { formatMoney } from "@/lib/money";
import { ShopsTable, type NetworkShop } from "../shops-table";

export const metadata = { title: "Network" };

type Overview = {
  network: { name: string; slug: string; currency: string; status: string; mode: string; value_per_100_points_minor: number };
  role: string | null;
  shops: NetworkShop[];
};

// The network admins' page. Anyone else gets a 404 (the database refuses them too).
export default async function NetworkPage({ params }: PageProps<"/network/[slug]">) {
  const { slug } = await params;
  const { supabase } = await requireUser(`/network/${slug}`);
  const { data, error } = await supabase.rpc("network_overview", { p_slug: slug.slice(0, 40) });
  if (error) notFound();
  const o = data as Overview;
  const n = o.network;
  const waiting = o.shops.filter((s) => s.status === "applied");
  const members = o.shops.filter((s) => s.status !== "applied");
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <p className="font-semibold">RewardCard <span className="badge badge-accent ml-1">Network admin</span></p>
          <Link href="/me" className="ml-auto text-sm text-muted hover:underline">My cards</Link>
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          title={<span className="flex flex-wrap items-center gap-2">{n.name}<span className="badge badge-warning">{n.mode}</span></span>}
          description={`${n.currency} · 100 points = ${formatMoney(n.value_per_100_points_minor, n.currency)}${n.status !== "active" ? ` · ${n.status}: shops can't apply right now` : ""}`}
        />
        {n.mode === "pilot" && (
          <p className="notice notice-warning text-sm">
            This network is a pilot. Shops can join and try it, but no money moves between shops until RewardCard turns on
            settlement.
          </p>
        )}
        <section className="panel" aria-labelledby="wait-h">
          <div className="panel-head"><h2 id="wait-h" className="panel-title">Waiting for a decision ({waiting.length})</h2></div>
          {waiting.length === 0 ? <p className="panel-pad text-sm text-muted">No applications waiting.</p>
            : <ShopsTable shops={waiting} canDecide />}
        </section>
        <section className="panel" aria-labelledby="mem-h">
          <div className="panel-head"><h2 id="mem-h" className="panel-title">Shops</h2></div>
          {members.length === 0 ? <p className="panel-pad text-sm text-muted">No shops yet.</p>
            : <ShopsTable shops={members} canDecide />}
        </section>
      </main>
    </div>
  );
}
