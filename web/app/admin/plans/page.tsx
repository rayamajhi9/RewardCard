import { requireAdmin } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { formatMoney, formatPoints, minorToInput } from "@/lib/money";
import { PLAN_NAMES, lastDay, type PlanCode } from "@/lib/billing";
import { CURRENCIES } from "@/lib/currencies";
import { DialogForm } from "../dialog-form";
import { savePrice, savePromotion } from "../actions";

export const metadata = { title: "Plans and prices" };

type Price = { plan: PlanCode; currency: string; interval: "month" | "year"; amount_minor: number; active: boolean };
type Promo = { code: string; kind: "percent" | "amount"; value: number; currency: string | null; periods: number; valid_until: string | null; max_uses: number | null; active: boolean; shops: number; uses: number };

const TZ = "Asia/Kathmandu";

function PriceFields({ p }: { p?: Price }) {
  const k = p ? `${p.plan}-${p.currency}-${p.interval}` : "new";
  return (
    <>
      {p ? (
        <>
          <input type="hidden" name="plan" value={p.plan} />
          <input type="hidden" name="currency" value={p.currency} />
          <input type="hidden" name="interval" value={p.interval} />
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="np-plan">Plan</label>
            <select id="np-plan" name="plan" className="input"><option value="growth">Growth</option><option value="plus">Plus</option></select>
          </div>
          <div>
            <label className="label" htmlFor="np-cur">Currency</label>
            <select id="np-cur" name="currency" className="input" defaultValue="USD">
              {Object.keys(CURRENCIES).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="np-int">Period</label>
            <select id="np-int" name="interval" className="input"><option value="month">Monthly</option><option value="year">Yearly</option></select>
          </div>
        </div>
      )}
      <div>
        <label className="label" htmlFor={`pr-amt-${k}`}>Price{p ? ` (${p.currency})` : ""}</label>
        <input id={`pr-amt-${k}`} name="amount" inputMode="decimal" required defaultValue={p ? minorToInput(p.amount_minor, p.currency) : ""} className="input" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={p ? p.active : true} /> On sale
      </label>
      <div>
        <label className="label" htmlFor={`pr-why-${k}`}>Reason</label>
        <input id={`pr-why-${k}`} name="reason" required maxLength={500} className="input" />
      </div>
    </>
  );
}

export default async function AdminPlans() {
  const { supabase, isOwner } = await requireAdmin();
  const [prices, promos] = await Promise.all([
    supabase.from("plan_prices").select("plan, currency, interval, amount_minor, active").order("currency").order("plan").order("interval"),
    supabase.rpc("admin_promotions"),
  ]);
  if (prices.error) throw new Error(prices.error.message);
  if (promos.error) throw new Error(promos.error.message);
  const rows = (prices.data ?? []) as Price[];
  const codes = (promos.data ?? []) as Promo[];
  return (
    <>
      <PageHeader
        title="Plans and prices"
        description="What shops pay. Shops in Nepal pay in NPR and everyone else in USD. A change applies to new invoices only; every change is in the audit log."
      />
      <section className="panel">
        <div className="panel-head flex items-center justify-between gap-3">
          <h2 className="panel-title">Prices</h2>
          {isOwner && (
            <DialogForm label="Add a price" title="Add a price" submitLabel="Save price" action={savePrice}>
              <PriceFields />
            </DialogForm>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="table table-stack">
            <thead>
              <tr><th>Plan</th><th>Currency</th><th>Period</th><th className="text-right">Price</th><th>On sale</th>{isOwner && <th><span className="sr-only">Actions</span></th>}</tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={`${p.plan}-${p.currency}-${p.interval}`}>
                  <td data-label="Plan">{PLAN_NAMES[p.plan]}</td>
                  <td data-label="Currency">{p.currency}</td>
                  <td data-label="Period">{p.interval === "year" ? "Yearly" : "Monthly"}</td>
                  <td data-label="Price" className="figure text-right">{formatMoney(p.amount_minor, p.currency)}</td>
                  <td data-label="On sale">{p.active ? "Yes" : "No"}</td>
                  {isOwner && (
                    <td data-label="">
                      <DialogForm label="Change" title={`${PLAN_NAMES[p.plan]} ${p.interval === "year" ? "yearly" : "monthly"} in ${p.currency}`} submitLabel="Save price" action={savePrice}>
                        <PriceFields p={p} />
                      </DialogForm>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head flex items-center justify-between gap-3">
          <h2 className="panel-title">Promo codes</h2>
          {isOwner && (
            <DialogForm label="New promo code" title="Promo code" intro="Saving an existing code changes it." submitLabel="Save code" action={savePromotion}>
              <div>
                <label className="label" htmlFor="pc-code">Code</label>
                <input id="pc-code" name="code" required pattern="[A-Za-z0-9_\-]{3,30}" maxLength={30} className="input" autoCapitalize="characters" />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label" htmlFor="pc-kind">Discount</label>
                  <select id="pc-kind" name="kind" className="input"><option value="percent">Percent off</option><option value="amount">Amount off</option></select>
                </div>
                <div>
                  <label className="label" htmlFor="pc-val">Value</label>
                  <input id="pc-val" name="value" inputMode="decimal" required className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="pc-cur">Currency <span className="text-subtle">(amount only)</span></label>
                  <select id="pc-cur" name="currency" className="input" defaultValue="NPR"><option>NPR</option><option>USD</option></select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label" htmlFor="pc-per">Periods per shop</label>
                  <input id="pc-per" name="periods" inputMode="numeric" defaultValue="1" className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="pc-max">Max shops <span className="text-subtle">(empty: no limit)</span></label>
                  <input id="pc-max" name="max_uses" inputMode="numeric" className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="pc-until">Last day <span className="text-subtle">(optional)</span></label>
                  <input id="pc-until" name="valid_until" type="date" className="input" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked /> Active</label>
              <div>
                <label className="label" htmlFor="pc-why">Reason</label>
                <input id="pc-why" name="reason" required maxLength={500} className="input" />
              </div>
            </DialogForm>
          )}
        </div>
        {codes.length === 0 ? (
          <p className="panel-pad text-sm text-muted">No promo codes yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr><th>Code</th><th>Discount</th><th>Periods</th><th>Last day</th><th>Shops used</th><th>Status</th></tr>
              </thead>
              <tbody>
                {codes.map((c) => (
                  <tr key={c.code}>
                    <td data-label="Code" className="font-mono">{c.code}</td>
                    <td data-label="Discount">{c.kind === "percent" ? `${c.value}% off` : `${formatMoney(c.value, c.currency ?? "NPR")} off`}</td>
                    <td data-label="Periods">{c.periods}</td>
                    <td data-label="Last day">{c.valid_until ? lastDay(c.valid_until, TZ) : "No end"}</td>
                    <td data-label="Shops used" className="figure">{formatPoints(c.shops)}{c.max_uses ? ` of ${formatPoints(c.max_uses)}` : ""}</td>
                    <td data-label="Status">{c.active ? "Active" : "Off"}</td>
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
