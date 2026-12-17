import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { formatMoney, formatPoints } from "@/lib/money";
import { METHOD_NAMES, PLAN_NAMES, formatDay, lastDay, type Invoice, type PaymentNotice, type PlanCode } from "@/lib/billing";

export const metadata = { title: "Revenue" };

type Row = { id: string; name: string; plan?: PlanCode; interval?: string; price_currency?: string; price_minor?: number; period_end: string; grace_until?: string; invoice_open?: boolean };
type Revenue = {
  mrr: { currency: string; mrr_minor: number; shops: number }[];
  received_30d: { currency: string; amount_minor: number }[];
  counts: Record<string, number> | null;
  renewals_due: Row[];
  past_due: Row[];
  trials_ending: Row[];
  open_invoices: (Invoice & { merchant_id: string; merchant: string })[];
};

type Notice = PaymentNotice & { merchant_id: string; shop: string; invoice: string; amount_minor: number; currency: string };

const TZ = "Asia/Kathmandu";
const STATES: [string, string][] = [
  ["active", "Paid"], ["canceling", "Ending"], ["past_due", "Payment due"], ["trialing", "Trial"], ["comp", "Free from RewardCard"], ["free", "Free"],
];

function ShopList({ title, rows, empty, detail }: { title: string; rows: Row[]; empty: string; detail: (r: Row) => React.ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="panel-title">{title} <span className="text-subtle">({rows.length})</span></h2>
      </div>
      {rows.length === 0 ? (
        <p className="panel-pad text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
              <Link href={`/admin/shops/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
              <span className="text-muted">{detail(r)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Money is shown per currency and never converted.
export default async function AdminRevenue() {
  const { supabase } = await requireAdmin();
  const [{ data, error }, noticesRes] = await Promise.all([supabase.rpc("admin_revenue"), supabase.rpc("admin_payment_notices")]);
  if (error) throw new Error(error.message);
  if (noticesRes.error) throw new Error(noticesRes.error.message);
  const notices = (noticesRes.data ?? []) as Notice[];
  const r = data as Revenue;
  const price = (x: Row) => (x.price_minor != null && x.price_currency ? formatMoney(x.price_minor, x.price_currency) : "");
  return (
    <>
      <PageHeader title="Revenue" description="Paid plans, money received and what needs chasing. Each currency is shown on its own; nothing is converted. Dates are in Nepal time." />
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">Payments to check <span className="text-subtle">({notices.length})</span></h2>
        </div>
        {notices.length === 0 ? (
          <p className="panel-pad text-sm text-muted">No shop is waiting for a payment to be checked.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {notices.map((n) => (
              <li key={n.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                <Link href={`/admin/shops/${n.merchant_id}`} className="font-medium hover:underline">{n.shop}</Link>
                <span className="text-muted">
                  {n.invoice} · {formatMoney(n.amount_minor, n.currency)} · {METHOD_NAMES[n.method] ?? n.method} ref{" "}
                  <span className="font-mono">{n.reference}</span> · told us {formatDay(n.updated_at, TZ)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(r.mrr.length ? r.mrr : [{ currency: "NPR", mrr_minor: 0, shops: 0 }]).map((m) => (
          <div key={m.currency} className="panel panel-pad">
            <dt className="text-sm text-muted">Monthly recurring revenue, {m.currency}</dt>
            <dd className="figure text-2xl font-semibold">{formatMoney(m.mrr_minor, m.currency)}</dd>
            <dd className="text-xs text-subtle">{formatPoints(m.shops)} paying shop{m.shops === 1 ? "" : "s"}; yearly plans counted as a twelfth</dd>
          </div>
        ))}
        {r.received_30d.map((m) => (
          <div key={`rx-${m.currency}`} className="panel panel-pad">
            <dt className="text-sm text-muted">Received in the last 30 days, {m.currency}</dt>
            <dd className="figure text-2xl font-semibold">{formatMoney(m.amount_minor, m.currency)}</dd>
            <dd className="text-xs text-subtle">After refunds</dd>
          </div>
        ))}
      </dl>
      <section className="panel panel-pad">
        <h2 className="sr-only">Shops by plan state</h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {STATES.map(([k, label]) => (
            <li key={k}>
              <span className="text-muted">{label}:</span> <span className="figure font-semibold">{formatPoints(r.counts?.[k] ?? 0)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">Open invoices <span className="text-subtle">({r.open_invoices.length})</span></h2>
        </div>
        {r.open_invoices.length === 0 ? (
          <p className="panel-pad text-sm text-muted">No invoices waiting for payment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr><th>Reference</th><th>Shop</th><th>Plan</th><th>Made</th><th className="text-right">Amount</th></tr>
              </thead>
              <tbody>
                {r.open_invoices.map((i) => (
                  <tr key={i.id}>
                    <td data-label="Reference" className="font-mono">{i.reference}</td>
                    <td data-label="Shop"><Link href={`/admin/shops/${i.merchant_id}`} className="font-medium hover:underline">{i.merchant}</Link></td>
                    <td data-label="Plan">{PLAN_NAMES[i.plan]}, {i.interval === "year" ? "yearly" : "monthly"}</td>
                    <td data-label="Made">{formatDay(i.created_at, TZ)}</td>
                    <td data-label="Amount" className="figure text-right">{formatMoney(i.amount_minor, i.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="grid gap-6 lg:grid-cols-3">
        <ShopList title="Payment due" rows={r.past_due} empty="Nobody is late." detail={(x) => `${x.plan ? PLAN_NAMES[x.plan] : ""} ${price(x)} · moves to Free after ${lastDay(x.grace_until ?? null, TZ)}`} />
        <ShopList title="Renewals in the next 14 days" rows={r.renewals_due} empty="No renewals coming up." detail={(x) => `${price(x)} · ends after ${lastDay(x.period_end, TZ)}${x.invoice_open ? " · invoice open" : ""}`} />
        <ShopList title="Trials ending in 7 days" rows={r.trials_ending} empty="No trials ending soon." detail={(x) => `ends after ${lastDay(x.period_end, TZ)}`} />
      </div>
    </>
  );
}
