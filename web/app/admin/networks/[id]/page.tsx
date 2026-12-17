import { notFound } from "next/navigation";
import { requireAdmin, STATUS_BADGE } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { ActionButton } from "@/components/ui/confirm-action";
import { formatMoney } from "@/lib/money";
import { DialogForm } from "../../dialog-form";
import { removeNetworkAdmin, setNetworkAdmin, setNetworkStatus } from "../actions";
import { ShopsTable, type NetworkShop } from "@/app/network/shops-table";

type Detail = {
  network: { id: string; slug: string; name: string; currency: string; status: string; mode: string;
             value_per_100_points_minor: number; created_at: string };
  admins: { user_id: string; email: string; role: string }[];
  shops: (NetworkShop & { merchant_id: string })[];
};

const NEXT_STATUS: Record<string, string[]> = { draft: ["active"], active: ["suspended", "draft"], suspended: ["active"] };

export default async function AdminNetwork({ params }: PageProps<"/admin/networks/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, isOwner } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_network", { p_network: id });
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const d = data as Detail;
  const n = d.network;
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Networks", href: "/admin/networks" }, { label: n.name }]}
        title={<span className="flex flex-wrap items-center gap-2">{n.name}
          <span className={STATUS_BADGE[n.status] ?? "badge badge-neutral"}>{n.status}</span>
          <span className="badge badge-warning">{n.mode}</span></span>}
        description={`/network/${n.slug} · ${n.currency} · 100 points = ${formatMoney(n.value_per_100_points_minor, n.currency)}`}
      />
      <section className="panel" aria-labelledby="st-h">
        <div className="panel-head"><h2 id="st-h" className="panel-title">Status</h2></div>
        <div className="panel-pad flex flex-col gap-3 text-sm text-muted">
          <p>Shops can apply only while the network is active. Every network stays in pilot until settlement between shops is
            built: no money moves between shops.</p>
          {isOwner && (
            <div className="flex flex-wrap gap-3">
              {(NEXT_STATUS[n.status] ?? []).map((s) => (
                <DialogForm key={s} label={s === "active" ? "Open to shops" : s === "suspended" ? "Suspend network" : "Set back to draft"}
                  title={`Make this network ${s}?`} submitLabel="Save" action={setNetworkStatus} danger={s === "suspended"}>
                  <input type="hidden" name="id" value={n.id} />
                  <input type="hidden" name="status" value={s} />
                  <div>
                    <label className="label" htmlFor={`ns-${s}`}>Reason (kept in the audit log)</label>
                    <textarea id={`ns-${s}`} name="reason" required maxLength={500} rows={3} className="input" />
                  </div>
                </DialogForm>
              ))}
            </div>
          )}
        </div>
      </section>
      <section className="panel" aria-labelledby="ad-h">
        <div className="panel-head"><h2 id="ad-h" className="panel-title">Network admins</h2></div>
        <ul className="divide-y divide-line text-sm">
          {d.admins.length === 0 && <li className="px-4 py-3 text-muted">No admins yet.</li>}
          {d.admins.map((a) => (
            <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="break-all">{a.email}</span>
              <span className="flex items-center gap-3">
                <span className={a.role === "owner" ? "badge badge-accent" : "badge badge-neutral"}>{a.role}</span>
                {isOwner && (
                  <ActionButton action={removeNetworkAdmin} fields={{ id: n.id, user: a.user_id }} label="Remove"
                    pendingLabel="Removing…" success={`${a.email} is no longer a network admin.`}
                    confirm={{ title: "Remove this network admin?", body: `${a.email} loses access to the network page at once.`,
                               confirmLabel: "Remove", danger: true }} />
                )}
              </span>
            </li>
          ))}
        </ul>
        {isOwner && (
          <div className="panel-pad border-t border-line">
            <DialogForm label="Add or change an admin" title="Network admin" submitLabel="Save" action={setNetworkAdmin}
              intro="They need to have signed in to RewardCard once. Owners and admins can both approve shops.">
              <input type="hidden" name="id" value={n.id} />
              <div>
                <label className="label" htmlFor="na-email">Email they sign in with</label>
                <input id="na-email" name="email" type="email" required maxLength={200} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="na-role">Role</label>
                <select id="na-role" name="role" defaultValue="admin" className="input">
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
            </DialogForm>
          </div>
        )}
      </section>
      <section className="panel" aria-labelledby="sh-h">
        <div className="panel-head"><h2 id="sh-h" className="panel-title">Shops</h2></div>
        {d.shops.length === 0 ? <p className="panel-pad text-sm text-muted">No shop has applied yet.</p>
          : <ShopsTable shops={d.shops} canDecide={isOwner} />}
      </section>
    </>
  );
}
