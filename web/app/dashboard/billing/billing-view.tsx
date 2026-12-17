import { CircleHelp, Mail, MessageCircle, Receipt } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { ActionButton } from "@/components/ui/confirm-action";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  INVOICE_STATUS,
  METHOD_NAMES,
  PLAN_NAMES,
  allowances,
  billsWarning,
  formatDay,
  lastDay,
  renewalText,
  stateSentence,
  usageHint,
  usageLevel,
  usageRows,
  usageText,
  type BillingOverview,
  type PaymentLine,
  type PaymentNotice,
  type PlanRow,
} from "@/lib/billing";
import { PlanChooser } from "./plan-chooser";
import { ReportPayment } from "./report-payment";
import { cancelInvoice, cancelPlan, resumePlan } from "./actions";

const STATE_BADGE: Record<BillingOverview["state"], [string, string]> = {
  free: ["Free", "badge-neutral"],
  trialing: ["Trial", "badge-accent"],
  active: ["Paid", "badge-success"],
  canceling: ["Ending", "badge-warning"],
  past_due: ["Payment due", "badge-danger"],
  comp: ["From RewardCard", "badge-accent"],
};

const LEVEL_TONE = { ok: "accent", near: "warning", full: "danger" } as const;

export type BillingViewProps = {
  b: BillingOverview;
  plans: PlanRow[];
  notice: PaymentNotice | null;
  // today in the shop's time zone (YYYY-MM-DD) and the zone itself
  today: string;
  tz: string;
  // RewardCard's payment details and help contacts, from the environment
  details: PaymentLine[];
  help: { whatsapp: string | null; email: string | null };
};

// The Billing page, top to bottom: what to pay (only while an invoice is open),
// where the shop stands, plans, history, then help. page.tsx loads the data.
export function BillingView({ b, plans, notice, today, tz, details, help }: BillingViewProps) {
  const [badge, badgeClass] = STATE_BADGE[b.state];
  const bills = billsWarning(b);
  const inv = b.open_invoice;
  // the owner's "I've paid" is waiting to be checked
  const reported = !!notice && !notice.dismissed_at;
  const invBadge: [string, string] = reported
    ? ["Checking your payment", "badge-accent"]
    : notice?.dismissed_at
      ? ["Payment not found", "badge-danger"]
      : INVOICE_STATUS.open;
  const day = (iso: string | null) => lastDay(iso, tz);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Billing" description="Your plan, what it allows, and your payments." />

      {/* 1. Action needed: only while an invoice is open */}
      {inv && (
        <section id="to-pay" className="panel scroll-mt-24 border-warning/40 ring-1 ring-warning/30" aria-labelledby="inv-h">
          <div className="panel-head flex flex-wrap items-center justify-between gap-3">
            <h2 id="inv-h" className="panel-title">To pay</h2>
            <span className={`badge ${invBadge[1]}`}>{invBadge[0]}</span>
          </div>
          <div className="panel-pad flex flex-col gap-5 text-sm">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <p className="text-muted">
                  {PLAN_NAMES[inv.plan]} plan, {inv.interval === "year" ? "yearly" : "monthly"}
                </p>
                <p className="figure text-3xl font-semibold">{formatMoney(inv.amount_minor, inv.currency)}</p>
                {inv.discount_minor > 0 && (
                  <p className="text-xs text-subtle">
                    <s>{formatMoney(inv.list_minor, inv.currency)}</s> less {formatMoney(inv.discount_minor, inv.currency)} with{" "}
                    {inv.promotion}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1 sm:items-end">
                <span className="text-subtle">Reference</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-base font-semibold">{inv.reference}</span>
                  <CopyButton text={inv.reference} label="Copy reference" />
                </span>
              </div>
            </div>

            {reported && (
              <p className="notice notice-info" role="status">
                <span>
                  You told us on {formatDay(notice!.updated_at, tz)} that you paid by {METHOD_NAMES[notice!.method] ?? notice!.method},
                  transaction ID <span className="font-mono">{notice!.reference}</span>. We&apos;re checking it and will switch your
                  plan on within one working day.
                </span>
              </p>
            )}
            {notice?.dismissed_at && (
              <p className="notice notice-warning" role="status">
                <span>We couldn&apos;t find this payment yet: {notice.dismiss_reason}. Check the transaction ID and tell us again.</span>
              </p>
            )}

            <ol className="flex flex-col gap-3 rounded-[var(--radius-panel)] bg-surface-muted p-4">
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">1</span>
                <div className="flex flex-col gap-1.5">
                  <p className="font-medium">
                    Send <span className="figure">{formatMoney(inv.amount_minor, inv.currency)}</span> to RewardCard
                  </p>
                  {details.length > 0 ? (
                    <ul className="flex flex-col gap-1.5">
                      {details.map((d) => (
                        <li key={d.text} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>{d.text}</span>
                          {d.copy && <CopyButton text={d.copy.value} label={d.copy.label} />}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted">RewardCard will send you bank, eSewa or Khalti details.</p>
                  )}
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">2</span>
                <p>
                  <span className="font-medium">Write </span>
                  <span className="font-mono font-semibold">{inv.reference}</span>
                  <span className="font-medium"> in the payment remarks.</span>{" "}
                  <span className="text-muted">It&apos;s how we match your payment to your shop.</span>
                </p>
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">3</span>
                <p>
                  <span className="font-medium">Press &ldquo;I&apos;ve paid&rdquo; and add the transaction ID from eSewa, Khalti or your bank.</span>{" "}
                  <span className="text-muted">We switch your plan on within one working day.</span>
                </p>
              </li>
            </ol>

            {b.can_manage && (
              <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                <ReportPayment reference={inv.reference} today={today} notice={notice} />
                <div className="flex flex-wrap items-center gap-2">
                  {!reported && (
                    <>
                      <a href="#plans" className="btn-ghost btn-sm">Change plan or add a promo code</a>
                      <ActionButton
                        action={cancelInvoice}
                        fields={{}}
                        label="Cancel invoice"
                        success="Invoice cancelled. Nothing was charged."
                        className="btn-ghost btn-sm"
                        confirm={{
                          title: `Cancel invoice ${inv.reference}?`,
                          body: "Already paid? Press \u201cI've paid\u201d instead, so we can find your payment. If you cancel, your plan stays as it is and this reference can't be paid. You can choose a plan again any time.",
                          confirmLabel: "Cancel invoice",
                          danger: true,
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 2. Where the shop stands */}
      <section className="panel" aria-labelledby="plan-h">
        <div className="panel-head flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 id="plan-h" className="panel-title">
              {b.plan_name} plan
            </h2>
            <span className={`badge ${badgeClass}`}>{badge}</span>
          </div>
          <span className="text-sm text-muted">{renewalText(b, tz)}</span>
        </div>
        <div className="panel-pad flex flex-col gap-5">
          <p className="text-sm">{stateSentence(b, tz)}</p>
          <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {usageRows(b).map((r) => {
              const level = usageLevel(r);
              const hint = usageHint(r);
              return (
                <li key={r.key} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span>{r.label.charAt(0).toUpperCase() + r.label.slice(1)}</span>
                    <span
                      className={`figure ${level === "full" ? "font-semibold text-danger" : level === "near" ? "font-semibold text-warning" : "text-muted"}`}
                    >
                      {usageText(r)}
                    </span>
                  </div>
                  {r.limit !== null && <Progress value={r.limit === 0 ? 100 : r.pct} label={`${r.label}: ${usageText(r)}`} tone={LEVEL_TONE[level]} />}
                  {hint && (
                    <p className={`text-xs ${level === "full" ? "text-danger" : "text-warning"}`}>
                      {hint}
                      {level === "full" && b.can_manage && r.key !== "bills_month" && (
                        <>
                          {" "}
                          <a href="#plans" className="font-medium underline underline-offset-2">See plans</a>
                        </>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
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

      {/* 3. Plans */}
      {b.can_manage ? (
        <section id="plans" className="panel scroll-mt-24" aria-labelledby="choose-h">
          <div className="panel-head">
            <h2 id="choose-h" className="panel-title">{b.plan === "free" ? "Upgrade your plan" : "Plans"}</h2>
          </div>
          <div className="panel-pad">
            <PlanChooser
              plan={b.plan}
              state={b.state}
              prices={b.prices}
              pay_currency={b.pay_currency}
              open_invoice={inv}
              paidUntil={day(b.period_end)}
              limits={allowances(plans)}
              paymentReported={reported}
            />
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted">Only the shop&apos;s owner can change the plan.</p>
      )}

      {/* 4. History */}
      <section className="panel" aria-labelledby="hist-h">
        <div className="panel-head">
          <h2 id="hist-h" className="panel-title">Invoices and payments</h2>
        </div>
        {b.invoices.length === 0 && b.payments.length === 0 ? (
          <EmptyState icon={Receipt} title="No invoices yet" compact>
            When you choose a paid plan, its invoice and your payments show here.
          </EmptyState>
        ) : (
          <div className="flex flex-col">
            {b.invoices.length > 0 && (
              <div className="overflow-x-auto">
                <table className="table table-stack">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Invoice</th>
                      <th>Plan</th>
                      <th>Status</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.invoices.map((i) => {
                      const [label, cls] = i.status === "open" ? invBadge : INVOICE_STATUS[i.status];
                      return (
                        <tr key={i.id}>
                          <td data-label="Date">{formatDay(i.created_at, tz)}</td>
                          <td data-label="Invoice" className="cell-lead font-mono">{i.reference}</td>
                          <td data-label="Plan">
                            {PLAN_NAMES[i.plan]}, {i.interval === "year" ? "yearly" : "monthly"}
                          </td>
                          <td data-label="Status">
                            <span className={`badge ${cls}`}>{label}</span>
                          </td>
                          <td data-label="Amount" className={`figure text-right ${i.status === "void" ? "text-subtle line-through" : ""}`}>
                            {formatMoney(i.amount_minor, i.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <h3 className="border-t border-line px-5 pt-4 text-sm font-semibold">Confirmed payments</h3>
            {b.payments.length === 0 ? (
              <p className="px-5 pt-1 pb-5 text-sm text-muted">No confirmed payments yet. A payment shows here once RewardCard has checked it.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table table-stack">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Invoice</th>
                      <th>Method</th>
                      <th>Transaction ID</th>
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
                        <td data-label="Transaction ID" className="font-mono">{p.reference}</td>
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
          </div>
        )}
      </section>

      {/* 5. Help */}
      <aside className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-line bg-surface-muted p-5 text-sm sm:flex-row sm:items-start sm:gap-4">
        <CircleHelp aria-hidden size={20} className="shrink-0 text-accent" />
        <div className="flex flex-col gap-2">
          <p className="font-medium">How long does it take?</p>
          <p className="text-muted">
            We check eSewa, Khalti and bank payments by hand, usually within one working day (Sunday to Friday). Your plan
            switches on as soon as we find the payment, and you&apos;ll see it under Confirmed payments.
          </p>
          {(help.whatsapp || help.email) && (
            <>
              <p className="text-muted">Not switched on after a working day? Send us your invoice reference:</p>
              <div className="flex flex-wrap gap-2">
                {help.whatsapp && (
                  <a className="btn-quiet btn-sm" href={`https://wa.me/${help.whatsapp.replace("+", "")}`} target="_blank" rel="noopener noreferrer">
                    <MessageCircle aria-hidden size={14} /> WhatsApp {help.whatsapp}
                  </a>
                )}
                {help.email && (
                  <a className="btn-quiet btn-sm" href={`mailto:${help.email}?subject=${encodeURIComponent(`Payment ${inv?.reference ?? ""}`.trim())}`}>
                    <Mail aria-hidden size={14} /> {help.email}
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
