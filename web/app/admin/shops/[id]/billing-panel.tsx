import { formatMoney, minorToInput } from "@/lib/money";
import { METHOD_NAMES, PLAN_NAMES, formatDay, lastDay, stateSentence, usageRows, usageText, type BillingOverview, type PaymentNotice } from "@/lib/billing";
import { DialogForm } from "../../dialog-form";
import { dismissNotice, givePlan, recordPayment, refundPayment } from "../../actions";

type AdminPayment = BillingOverview["payments"][number] & { note: string | null; recorded_by_email: string | null; refunded_minor: number };
export type AdminBilling = Omit<BillingOverview, "payments"> & {
  payments: AdminPayment[];
  events: { at: string; actor_email: string | null; action: string; reason: string | null }[];
};

const today = () => new Date().toISOString().slice(0, 10);

// A shop's subscription, as RewardCard sees it, with the owner-only billing actions.
export function BillingPanel({ id, b, tz, isOwner, notice }: { id: string; b: AdminBilling; tz: string; isOwner: boolean; notice: PaymentNotice | null }) {
  const waiting = notice && !notice.dismissed_at ? notice : null;
  const inv = b.open_invoice;
  return (
    <section className="panel" aria-labelledby="billing-h">
      <div className="panel-head">
        <h2 id="billing-h" className="panel-title">
          Subscription
        </h2>
      </div>
      <div className="panel-pad flex flex-col gap-5 text-sm">
        <p>{stateSentence(b, tz)}</p>
        <ul className="grid gap-2 sm:grid-cols-4">
          {usageRows(b).map((r) => (
            <li key={r.key}>
              <span className="text-subtle">{r.label.charAt(0).toUpperCase() + r.label.slice(1)}</span>
              <br />
              <span className={`figure ${r.over ? "font-semibold text-danger" : ""}`}>{usageText(r)}</span>
            </li>
          ))}
        </ul>

        {inv ? (
          <div className="rounded-[var(--radius-panel)] border border-line p-4">
            <p className="font-medium">
              Open invoice <span className="font-mono">{inv.reference}</span>: {PLAN_NAMES[inv.plan]}{" "}
              {inv.interval === "year" ? "yearly" : "monthly"},{" "}
              <span className="figure font-semibold">{formatMoney(inv.amount_minor, inv.currency)}</span>
              {inv.promotion ? ` (code ${inv.promotion})` : ""}
            </p>
            <p className="mt-1 text-muted">Made {formatDay(inv.created_at, tz)}. Check your statement for this reference, then record it.</p>
            {waiting && (
              <div className="notice notice-info mt-3" role="status">
                <p className="font-medium">The shop says it has paid</p>
                <p>
                  {METHOD_NAMES[waiting.method] ?? waiting.method}, reference <span className="font-mono">{waiting.reference}</span>, paid{" "}
                  {formatDay(`${waiting.paid_on}T12:00:00Z`, tz)}. Told us {formatDay(waiting.updated_at, tz)}
                  {waiting.created_by_email ? ` (${waiting.created_by_email})` : ""}.
                </p>
                {waiting.note && <p>Note: {waiting.note}</p>}
              </div>
            )}
            {notice?.dismissed_at && (
              <p className="mt-3 text-muted">The shop&apos;s last notice was marked not found: {notice.dismiss_reason}</p>
            )}
            {isOwner && (
              <div className="mt-3 flex flex-wrap gap-2">
                <DialogForm
                  label="Record payment"
                  buttonClass="btn btn-sm"
                  title={`Record payment for ${inv.reference}`}
                  intro={`${formatMoney(inv.amount_minor, inv.currency)} for ${PLAN_NAMES[inv.plan]}. The plan starts or extends as soon as you save.`}
                  submitLabel="Record payment"
                  action={recordPayment}
                >
                  <input type="hidden" name="id" value={id} />
                  <div>
                    <label className="label" htmlFor="p-method">How they paid</label>
                    <select id="p-method" name="method" className="input" defaultValue={waiting?.method ?? "esewa"}>
                      {Object.entries(METHOD_NAMES).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="p-ref">Transaction ID or receipt number</label>
                    <input id="p-ref" name="reference" required maxLength={120} defaultValue={waiting?.reference ?? ""} className="input" autoComplete="off" />
                  </div>
                  <div>
                    <label className="label" htmlFor="p-date">Paid on</label>
                    <input id="p-date" name="paid_on" type="date" defaultValue={waiting?.paid_on ?? today()} className="input" />
                  </div>
                  <div>
                    <label className="label" htmlFor="p-note">Note <span className="text-subtle">(optional)</span></label>
                    <input id="p-note" name="note" maxLength={500} className="input" />
                  </div>
                </DialogForm>
                {waiting && (
                  <DialogForm
                    label="Payment not found"
                    title="Tell the shop the payment wasn't found"
                    intro="The shop sees your reason on its Billing page and can tell us again. The invoice stays open."
                    submitLabel="Send"
                    action={dismissNotice}
                    danger
                  >
                    <input type="hidden" name="id" value={id} />
                    <input type="hidden" name="notice" value={waiting.id} />
                    <div>
                      <label className="label" htmlFor="d-why">Reason</label>
                      <input id="d-why" name="reason" required maxLength={300} className="input" placeholder="No eSewa payment with that ID yet" />
                    </div>
                  </DialogForm>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-muted">No open invoice. The shop owner opens one by choosing a plan on their Billing page.</p>
        )}

        {isOwner && (
          <DialogForm
            label="Give a plan or move to Free"
            title="Change this shop's plan"
            intro="For partners, goodwill or corrections. No payment is recorded, and any open invoice is cancelled."
            submitLabel="Change plan"
            action={givePlan}
          >
            <input type="hidden" name="id" value={id} />
            <div>
              <label className="label" htmlFor="g-plan">Plan</label>
              <select id="g-plan" name="plan" className="input" defaultValue="growth">
                <option value="growth">Growth, free from RewardCard</option>
                <option value="plus">Plus, free from RewardCard</option>
                <option value="free">Free plan</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="g-until">Until <span className="text-subtle">(last day; empty for no end)</span></label>
              <input id="g-until" name="until" type="date" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="g-reason">Reason</label>
              <textarea id="g-reason" name="reason" required maxLength={500} rows={2} className="input" />
            </div>
          </DialogForm>
        )}

        <div>
          <p className="mb-2 font-medium">Payments</p>
          {b.payments.length === 0 ? (
            <p className="text-muted">No payments yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table table-stack">
                <thead>
                  <tr>
                    <th>Paid</th>
                    <th>Invoice</th>
                    <th>Method and reference</th>
                    <th>Recorded by</th>
                    <th className="text-right">Amount</th>
                    {isOwner && <th><span className="sr-only">Actions</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {b.payments.map((p) => {
                    const left = p.amount_minor - p.refunded_minor;
                    return (
                      <tr key={p.id}>
                        <td data-label="Paid">{formatDay(p.paid_at, tz)}</td>
                        <td data-label="Invoice" className="font-mono">{p.invoice ?? "–"}</td>
                        <td data-label="Method and reference">
                          {p.kind === "refund" ? "Refund" : (METHOD_NAMES[p.method] ?? p.method)} · <span className="font-mono">{p.reference}</span>
                          {p.note ? <span className="block text-xs text-subtle">{p.note}</span> : null}
                        </td>
                        <td data-label="Recorded by" className="break-all">{p.recorded_by_email ?? "–"}</td>
                        <td data-label="Amount" className="figure text-right">
                          {formatMoney(p.amount_minor, p.currency)}
                          {p.refunded_minor > 0 && <span className="block text-xs text-subtle">{formatMoney(p.refunded_minor, p.currency)} refunded</span>}
                        </td>
                        {isOwner && (
                          <td data-label="">
                            {p.kind === "payment" && left > 0 && (
                              <DialogForm
                                label="Refund"
                                title={`Refund ${p.reference}`}
                                intro={`Up to ${formatMoney(left, p.currency)}. The plan is not changed; use "Give a plan" for that.`}
                                submitLabel="Record refund"
                                action={refundPayment}
                                danger
                              >
                                <input type="hidden" name="id" value={id} />
                                <input type="hidden" name="payment" value={p.id} />
                                <div>
                                  <label className="label" htmlFor={`r-amt-${p.id}`}>Amount ({p.currency})</label>
                                  <input id={`r-amt-${p.id}`} name="amount" inputMode="decimal" required defaultValue={minorToInput(left, p.currency)} className="input" />
                                </div>
                                <div>
                                  <label className="label" htmlFor={`r-ref-${p.id}`}>Refund reference</label>
                                  <input id={`r-ref-${p.id}`} name="reference" required maxLength={120} className="input" />
                                </div>
                                <div>
                                  <label className="label" htmlFor={`r-why-${p.id}`}>Reason</label>
                                  <textarea id={`r-why-${p.id}`} name="reason" required maxLength={500} rows={2} className="input" />
                                </div>
                              </DialogForm>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <details>
          <summary className="cursor-pointer font-medium">Billing history ({b.events.length})</summary>
          <ul className="mt-2 divide-y divide-line">
            {b.events.map((e, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {e.action.replace(/[._]/g, " ")}
                  {e.reason ? <span className="text-muted">: {e.reason}</span> : null}
                </span>
                <span className="text-xs text-subtle">
                  {formatDay(e.at, tz)} · {e.actor_email ?? "system"}
                </span>
              </li>
            ))}
          </ul>
        </details>
        {b.period_end && <p className="text-xs text-subtle">Current period ends after {lastDay(b.period_end, tz)} ({tz}).</p>}
      </div>
    </section>
  );
}
