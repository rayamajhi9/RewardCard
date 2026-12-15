import Link from "next/link";
import { requireStaffMerchant } from "@/lib/session";
import { formatMoney, formatPoints } from "@/lib/money";

export default async function Overview() {
  const { supabase, merchant } = await requireStaffMerchant();
  const [members, orders] = await Promise.all([
    supabase.from("memberships").select("points_balance").eq("merchant_id", merchant.id),
    supabase.from("orders").select("amount_minor, discount_minor, net_minor").eq("merchant_id", merchant.id),
  ]);
  if (members.error) throw members.error;
  if (orders.error) throw orders.error;
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + (f(r) ?? 0), 0);
  const kpis = [
    ["Customers", formatPoints(members.data.length)],
    ["Orders", formatPoints(orders.data.length)],
    ["Net revenue", formatMoney(sum(orders.data, (o) => o.net_minor), merchant.currency)],
    ["Point discounts given", formatMoney(sum(orders.data, (o) => o.discount_minor), merchant.currency)],
    ["Points outstanding", formatPoints(sum(members.data, (m) => m.points_balance))],
  ];
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Overview</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {kpis.map(([label, value]) => (
          <div key={label} className="card">
            <p className="label">{label}</p>
            <p className="text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="card text-sm text-stone-600">
        Customer page: <Link className="text-emerald-700 underline" href={`/m/${merchant.slug}`}>/m/{merchant.slug}</Link>
        . Share it, or print it as a QR code at the counter.
      </div>
    </div>
  );
}
