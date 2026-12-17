import { redirect } from "next/navigation";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { ActionButton } from "@/components/ui/confirm-action";
import { CopyButton } from "@/components/ui/copy-button";
import { manualPaymentDetails } from "@/lib/providers/payments";
import {
  METHOD_NAMES,
  PLAN_COLUMNS,
  PLAN_NAMES,
  allowances,
  billsWarning,
  formatDay,
  lastDay,
  stateSentence,
  usageRows,
  usageText,
  type BillingOverview,
  type PaymentNotice,
  type PlanRow,
} from "@/lib/billing";
import { PlanChooser } from "./plan-chooser";
import { ReportPayment } from "./report-payment";
import { cancelPlan, resumePlan } from "./actions";

export const metadata = { title: "Billing" };

const STATE_BADGE: Record<BillingOverview["state"], [string, string]> = {
  free: ["Free", "badge-neutral"],
  trialing: ["Trial", "badge-accent"],
  active: ["Paid", "badge-success"],
  canceling: ["Ending", "badge-warning"],
  past_due: ["Payment due", "badge-danger"],
  comp: ["From RewardCard", "badge-accent"],
};

export default async function BillingPage() {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "settings")) redirect("/dashboard");
  const [{ data, error }, plans, noticeRes] = await Promise.all([
    supabase.rpc("billing_overview", { p_merchant: merchant.id }),
    supabase.from("plans").select(PLAN_COLUMNS).order("sort"),
    supabase.rpc("billing_payment_notice", { p_merchant: merchant.id }),
  ]);
  if (error) throw error;
  if (plans.error) throw plans.error;
  if (noticeRes.error) throw noticeRes.error;
  const notice = (noticeRes.data ?? null) as PaymentNotice | null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: merchant.timezone }).format(new Date());
  const b = data as BillingOverview;
  const tz = merchant.timezone;
  const [badge, badgeClass] = STATE_BADGE[b.state];
  const bills = billsWarning(b);
  const inv = b.open_invoice;
  const details = manualPaymentDetails();
  const day = (iso: string | null) => lastDay(iso, tz);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Billing" description="Your RewardCard plan, what it allows, and your payments." />

      <section className="panel" aria-labelledby="plan-h">
        <div className="panel-head flex items-center justify-between gap-3">
          <h2 id="plan-h" className="panel-title">
            {b.plan_name} plan
          </h2>
          <span className={`badge ${badgeClass}`}>{badge}</span>
        </div>
        <div className="panel-pad flex flex-col gap-5">
          <p className="text-sm">{stateSentence(b, tz)}</p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {usageRows(b).map((r) => (
              <li key={r.key} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>{r.label.charAt(0).toUpperCase() + r.label.slice(1)}</span>
                  <span className={`figure ${r.over ? "font-semibold text-danger" : "text-muted"}`}>{usageText(r)}</span>
                </div>
                {r.limit !== null && <Progress value={r.pct} label={`${r.label}: ${usageText(r)}`} tone="accent" />}
              </li>
            ))}
          </ul>
          {bills && <p className="notice notice-warning">{bills}</p>}
          {b.can_manage && (b.state === "canceling" || b.state === "active") && (
            <div>
              {b.state === "canceling" ? (
                <ActionButton action={resumePlan} fields={{}} label={`Keep ${b.plan_name}`} success="Your plan will carry on." className="btn-quiet btn-sm" />
              ) : (
                <ActionButton
                  action={cancelPlan}
                  fields={{}}
                  label="Cancel plan"
                  success="Cancelled. You keep your plan until the period ends."
                  confirm={{
                    title: `Cancel ${b.plan_name}?`,
                    body: `You keep ${b.plan_name} until ${day(b.period_end)}, then move to Free. Nothing is deleted, but you can't add more than Free allows.`,
                    confirmLabel: "Cancel plan",
                    danger: true,
                  }}
                />
              )}
            </div>
          )}
        </div>
      </section>

      {inv && (
        <section className="panel" aria-labelledby="inv-h">
          <div className="panel-head">
            <h2 id="inv-h" className="panel-title">To pay</h2>
          </div>
          <div className="panel-pad flex flex-col gap-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-subtle">Plan</dt>
                <dd className="font-medium">
                  {PLAN_NAMES[inv.plan]}, {inv.interval === "year" ? "yearly" : "monthly"}
                </dd>
              </div>
              <div>
                <dt className="text-subtle">Amount</dt>
                <dd className="figure text-lg font-semibold">{formatMoney(inv.amount_minor, inv.currency)}</dd>
                {inv.discount_minor > 0 && (
                  <dd className="text-xs text-subtle">
                    {formatMoney(inv.list_minor, inv.currency)} less {formatMoney(inv.discount_minor, inv.currency)} ({inv.promotion})
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-subtle">Reference</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{inv.reference}</span>
                  <CopyButton text={inv.reference} label="Copy reference" />
                </dd>
              </div>
            </dl>
            <div className="rounded-[var(--radius-panel)] bg-surface-muted p-4">
              <p className="font-medium">How to pay</p>
              {details.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1">
                  {details.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-muted">RewardCard will send you bank, eSewa or Khalti details.</p>
              )}
              <p className="mt-2 text-muted">
                Put <span className="font-mono font-semibold text-ink">{inv.reference}</span> in the payment note. Your plan
                starts as soon as RewardCard confirms the payment, usually within one working day.
              </p>
            </div>
            {notice && !notice.dismissed_at && (
              <p className="notice notice-info" role="status">
                <span>
                  You told us on {formatDay(notice.updated_at, tz)} that you paid by {METHOD_NAMES[notice.method] ?? notice.method}, reference{" "}
                  <span className="font-mono">{notice.reference}</span>. RewardCard is checking it.
                </span>
              </p>
            )}
            {notice?.dismissed_at && (
              <p className="notice notice-warning" role="status">
                <span>RewardCard couldn&apos;t find this payment yet: {notice.dismiss_reason}. Check the reference and tell us again.</span>
              </p>
            )}
            {b.can_manage && <ReportPayment reference={inv.reference} today={today} notice={notice} />}
          </div>
        </section>
      )}

      {b.can_manage ? (
        <section className="panel" aria-labelledby="choose-h">
          <div className="panel-head">
            <h2 id="choose-h" className="panel-title">Plans</h2>
          </div>
          <div className="panel-pad">
            <PlanChooser plan={b.plan} state={b.state} prices={b.prices} pay_currency={b.pay_currency} open_invoice={inv} paidUntil={day(b.period_end)} limits={allowances((plans.data ?? []) as PlanRow[])} />
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted">Only the shop&apos;s owner can change the plan.</p>
      )}

      <section className="panel" aria-labelledby="pay-h">
        <div className="panel-head">
          <h2 id="pay-h" className="panel-title">Payments</h2>
        </div>
        {b.payments.length === 0 ? (
          <p className="panel-pad text-sm text-muted">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Invoice</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Covers</th>
                  <th className="text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {b.payments.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Date">{formatDay(p.paid_at, tz)}</td>
                    <td data-label="Invoice" className="font-mono">{p.invoice ?? "–"}</td>
                    <td data-label="Method">{p.kind === "refund" ? "Refund" : (METHOD_NAMES[p.method] ?? p.method)}</td>
                    <td data-label="Reference" className="font-mono">{p.reference}</td>
                    <td data-label="Covers">
                      {p.covers_start && p.covers_end ? `${formatDay(p.covers_start, tz)} to ${day(p.covers_end)}` : "–"}
                    </td>
                    <td data-label="Amount" className="figure text-right">{formatMoney(p.amount_minor, p.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
