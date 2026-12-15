import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffMerchant } from "@/lib/session";
import { formatMoney, formatPoints } from "@/lib/money";
import PrintButton from "./print-button";

const KIND: Record<string, string> = {
  earn_order: "Earned on order",
  earn_checkin: "Earned on check-in",
  earn_signup: "Welcome bonus",
  redeem: "Redeemed",
  adjust: "Adjustment",
  reversal: "Reversal",
  expire: "Expired",
};

export default async function StatementPage({ params }: PageProps<"/dashboard/customers/[id]">) {
  const { id } = await params;
  const { supabase, merchant } = await requireStaffMerchant();
  const { data: m } = await supabase
    .from("memberships")
    .select("id, points_balance, lifetime_spend_minor, visit_count, created_at, customer:customers(name, email, phone)")
    .eq("id", id)
    .eq("merchant_id", merchant.id)
    .maybeSingle();
  if (!m) notFound();
  const [{ data: orders }, { data: ledger }] = await Promise.all([
    supabase
      .from("orders")
      .select("id, external_ref, ordered_at, amount_minor, points_redeemed, discount_minor, net_minor, redeem_rate")
      .eq("membership_id", id)
      .order("ordered_at"),
    supabase.from("points_ledger").select("id, kind, delta, order_id, created_at, note").eq("membership_id", id).order("created_at"),
  ]);
  const c = m.customer as unknown as { name: string | null; email: string | null; phone: string | null };
  const money = (x: number) => formatMoney(x, merchant.currency);
  const earned = (ledger ?? []).filter((l) => l.delta > 0).reduce((a, l) => a + l.delta, 0);
  const spent = (ledger ?? []).filter((l) => l.delta < 0).reduce((a, l) => a - l.delta, 0);
  const refById = new Map((orders ?? []).map((o) => [o.id, o.external_ref]));
  const dateById = new Map((orders ?? []).map((o) => [o.id, o.ordered_at as string]));
  return (
    <div className="flex flex-col gap-6">
      <div className="no-print flex gap-3">
        <Link href="/dashboard/customers" className="btn-quiet">
          ← Customers
        </Link>
        <PrintButton />
      </div>
      <div>
        <p className="label">{merchant.name} · Loyalty statement</p>
        <h1 className="text-2xl font-semibold">{c?.name || "Unnamed"}</h1>
        <p className="text-sm text-stone-600">{c?.email ?? c?.phone}</p>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {[
          ["Opening balance", "0"],
          ["Points earned", formatPoints(earned)],
          ["Points redeemed", formatPoints(spent)],
          ["Closing balance", formatPoints(m.points_balance)],
          ["Total paid", money(m.lifetime_spend_minor)],
        ].map(([l, v]) => (
          <div key={l} className="card">
            <p className="label">{l}</p>
            <p className="text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <section className="card overflow-x-auto p-0">
        <h2 className="px-5 pt-4 font-semibold">Orders ({orders?.length ?? 0})</h2>
        <table className="table mt-2">
          <thead>
            <tr>
              <th>Date</th>
              <th>Ref</th>
              <th>Gross</th>
              <th>Points used</th>
              <th>Discount</th>
              <th>Net paid</th>
            </tr>
          </thead>
          <tbody>
            {(orders ?? []).map((o) => (
              <tr key={o.id}>
                <td>{new Date(o.ordered_at).toLocaleString("en", { timeZone: merchant.timezone })}</td>
                <td>{o.external_ref}</td>
                <td>{money(o.amount_minor)}</td>
                <td>{formatPoints(o.points_redeemed)}</td>
                <td>{money(o.discount_minor)}</td>
                <td>{money(o.net_minor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card overflow-x-auto p-0">
        <h2 className="px-5 pt-4 font-semibold">Points history</h2>
        <table className="table mt-2">
          <thead>
            <tr>
              <th>When</th>
              <th>What</th>
              <th>Order</th>
              <th className="text-right">Points</th>
            </tr>
          </thead>
          <tbody>
            {(ledger ?? []).map((l) => (
              <tr key={l.id}>
                <td>
                  {new Date((l.order_id && dateById.get(l.order_id)) || l.created_at).toLocaleString("en", {
                    timeZone: merchant.timezone,
                  })}
                </td>
                <td>
                  {KIND[l.kind] ?? l.kind}
                  {l.note ? ` · ${l.note}` : ""}
                </td>
                <td>{l.order_id ? refById.get(l.order_id) : ""}</td>
                <td className={`text-right ${l.delta > 0 ? "text-emerald-700" : "text-red-700"}`}>
                  {l.delta > 0 ? "+" : ""}
                  {formatPoints(l.delta)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
