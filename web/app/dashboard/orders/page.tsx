import Link from "next/link";
import { requireStaffMerchant } from "@/lib/session";
import { listMembers, memberLabel } from "@/lib/members";
import { formatMoney, formatPoints } from "@/lib/money";

type OrderRow = {
  id: string;
  external_ref: string | null;
  voided_at: string | null;
  ordered_at: string;
  amount_minor: number;
  points_redeemed: number;
  discount_minor: number;
  net_minor: number;
  membership_id: string | null;
};

export default async function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  const { supabase, merchant } = await requireStaffMerchant();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const member = str("member");
  const q = str("q");
  const from = str("from");
  const to = str("to");

  let query = supabase
    .from("orders")
    .select("id, external_ref, ordered_at, amount_minor, points_redeemed, discount_minor, net_minor, membership_id, voided_at")
    .eq("merchant_id", merchant.id)
    .order("ordered_at", { ascending: false })
    .limit(500);
  if (member) query = query.eq("membership_id", member);
  if (q) query = query.ilike("external_ref", `%${q.replace(/[%_]/g, "")}%`);
  if (from) query = query.gte("ordered_at", new Date(`${from}T00:00:00`).toISOString());
  if (to) query = query.lt("ordered_at", new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString());

  const [{ data: orders, error }, members] = await Promise.all([query, listMembers(supabase, merchant.id)]);
  if (error) throw error;
  const rows = (orders ?? []) as OrderRow[];
  const orderIds = rows.map((o) => o.id);
  const { data: earned } = orderIds.length
    ? await supabase.from("points_ledger").select("order_id, delta").in("order_id", orderIds).eq("kind", "earn_order")
    : { data: [] as { order_id: string; delta: number }[] };
  const earnedBy = new Map<string, number>();
  for (const e of earned ?? []) earnedBy.set(e.order_id!, (earnedBy.get(e.order_id!) ?? 0) + e.delta);
  const nameBy = new Map(members.map((m) => [m.id, memberLabel(m)]));
  const money = (m: number) => formatMoney(m, merchant.currency);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Orders</h1>
      <form className="card flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="q">
            Bill no. / note
          </label>
          <input id="q" name="q" defaultValue={q} className="input" />
        </div>
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="member">
            Customer
          </label>
          <select id="member" name="member" defaultValue={member} className="input">
            <option value="">All customers</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {memberLabel(m)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">
            From
          </label>
          <input id="from" name="from" type="date" defaultValue={from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="to">
            To
          </label>
          <input id="to" name="to" type="date" defaultValue={to} className="input" />
        </div>
        <button className="btn">Filter</button>
        <Link href="/dashboard/orders" className="btn-quiet">
          Clear
        </Link>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Customer</th>
              <th>Ref</th>
              <th>Gross</th>
              <th>Points discount</th>
              <th>Net paid</th>
              <th>Points earned / used</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap">{new Date(o.ordered_at).toLocaleString("en", { timeZone: merchant.timezone })}</td>
                <td>{o.membership_id ? nameBy.get(o.membership_id) : "—"}</td>
                <td>
                  {o.external_ref}
                  {o.voided_at && <span className="ml-2 text-xs font-medium text-danger">Voided</span>}
                </td>
                <td>{money(o.amount_minor)}</td>
                <td>{money(o.discount_minor)}</td>
                <td className="font-medium">{money(o.net_minor)}</td>
                <td>
                  <span className="text-emerald-700">+{formatPoints(earnedBy.get(o.id) ?? 0)}</span> /{" "}
                  <span className="text-red-700">−{formatPoints(o.points_redeemed)}</span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-stone-500">
                  No orders match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
