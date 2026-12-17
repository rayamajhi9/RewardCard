import Link from "next/link";
import { requireAdmin, STATUS_BADGE } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Network } from "lucide-react";
import { CURRENCIES } from "@/lib/currencies";
import { formatMoney } from "@/lib/money";
import { CreateNetwork } from "./create-form";

export const metadata = { title: "Networks" };

type Row = {
  id: string; slug: string; name: string; currency: string; status: string; mode: string;
  value_per_100_points_minor: number; shops: number; applications: number; admins: number;
};

export default async function AdminNetworks() {
  const { supabase, isOwner } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_networks");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  return (
    <>
      <PageHeader
        title="Networks"
        description="Groups of shops where customers earn and spend shared network points. Every network is in pilot until settlement between shops is built."
        actions={isOwner ? <CreateNetwork currencies={Object.keys(CURRENCIES)} /> : undefined}
      />
      <section className="panel" aria-label="Networks">
        {rows.length === 0 ? (
          <EmptyState icon={Network} title="No networks yet">Create one to let shops apply.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr><th>Network</th><th>Status</th><th>100 points</th><th>Shops</th><th>Waiting</th><th>Admins</th></tr>
              </thead>
              <tbody>
                {rows.map((n) => (
                  <tr key={n.id}>
                    <td data-label="Network"><Link href={`/admin/networks/${n.id}`} className="font-medium hover:underline">{n.name}</Link>
                      <span className="block text-xs text-subtle">/network/{n.slug}</span></td>
                    <td data-label="Status"><span className={STATUS_BADGE[n.status] ?? "badge badge-neutral"}>{n.status}</span>{" "}
                      <span className="badge badge-warning">{n.mode}</span></td>
                    <td data-label="100 points">{formatMoney(n.value_per_100_points_minor, n.currency)}</td>
                    <td data-label="Shops">{n.shops}</td>
                    <td data-label="Waiting">{n.applications}</td>
                    <td data-label="Admins">{n.admins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
