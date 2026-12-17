"use client";

import { useActionState, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Check, Clock, Loader2, Tag, X } from "lucide-react";
import { FormMessage } from "@/components/ui/form-message";
import { formatMoney } from "@/lib/money";
import {
  PLAN_NAMES,
  PLAN_ORDER,
  limitText,
  priceFor,
  quoteFor,
  type BillingOverview,
  type Interval,
  type PlanAllowance,
  type PlanCode,
  type Quote,
} from "@/lib/billing";
import { choosePlan, quotePromo } from "./actions";

// the plan most shops pick; it gets the highlight
const POPULAR: PlanCode = "growth";

// a submit button that names the plan; only the pressed one shows the spinner
function PlanButton({ code, chosen, onChoose, className, children }: {
  code: PlanCode; chosen: PlanCode | null; onChoose: (c: PlanCode) => void; className: string; children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  const busy = pending && chosen === code;
  return (
    <button type="submit" name="plan" value={code} className={className} disabled={pending} onClick={() => onChoose(code)}>
      {busy && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
      {busy ? "Making your invoice…" : children}
    </button>
  );
}

type Props = Pick<BillingOverview, "plan" | "state" | "prices" | "pay_currency" | "open_invoice"> & {
  // the last paid day, shown when a smaller plan has to wait for it
  paidUntil?: string;
  // what each plan allows, from the plans table
  limits: Partial<Record<PlanCode, PlanAllowance>>;
  // the owner has told us they paid the open invoice: don't let them replace it
  paymentReported?: boolean;
};

// Plan cards with a monthly/yearly switch and a promo code that previews its
// discount on the cards. Choosing a paid plan opens an invoice; nothing changes
// until RewardCard records the payment. The database decides every price.
export function PlanChooser({ plan, state, prices, pay_currency, open_invoice, paidUntil, limits, paymentReported }: Props) {
  const [interval, setInterval] = useState<Interval>(open_invoice?.interval ?? "month");
  const [result, action] = useActionState(choosePlan, null);
  const [chosen, setChosen] = useState<PlanCode | null>(null);
  const [promo, setPromo] = useState("");
  const [applied, setApplied] = useState<{ code: string; quotes: Quote[] } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();
  const paying = state === "active" || state === "canceling";
  // a preview only counts while the box still holds the code it was made for
  const live = applied && promo.trim().toUpperCase() === applied.code ? applied : null;

  function apply() {
    setPromoError(null);
    startCheck(async () => {
      const r = await quotePromo(promo);
      if ("error" in r) {
        setApplied(null);
        setPromoError(r.error);
      } else {
        setApplied(r);
      }
    });
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="interval" value={interval} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Billing period</legend>
          {(["month", "year"] as Interval[]).map((i) => (
            <label
              key={i}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-sm ring-1 has-[:focus-visible]:outline-2 ${
                interval === i ? "bg-accent text-white ring-accent" : "ring-line text-muted hover:bg-surface-muted"
              }`}
            >
              <input type="radio" name="interval-view" value={i} checked={interval === i} onChange={() => setInterval(i)} className="sr-only" />
              {i === "month" ? "Monthly" : "Yearly"}
              {i === "year" && (
                <span className={`rounded-full px-1.5 text-xs font-medium ${interval === i ? "bg-white/20" : "bg-success-soft text-success"}`}>
                  2 months free
                </span>
              )}
            </label>
          ))}
        </fieldset>

        <div className="w-full sm:max-w-xs">
          <label className="label" htmlFor="b-promo">
            Promo code <span className="text-subtle">(optional)</span>
          </label>
          <div className="flex gap-2">
            <input
              id="b-promo"
              name="promo"
              maxLength={30}
              autoCapitalize="characters"
              autoComplete="off"
              className="input uppercase"
              value={promo}
              aria-invalid={promoError ? true : undefined}
              aria-describedby="b-promo-msg"
              onChange={(e) => {
                setPromo(e.target.value);
                setPromoError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (promo.trim()) apply();
                }
              }}
            />
            <button type="button" className="btn-quiet shrink-0" onClick={apply} disabled={checking || !promo.trim()}>
              {checking && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
              {checking ? "Checking…" : "Apply"}
            </button>
          </div>
          <p id="b-promo-msg" className="mt-1 min-h-4 text-xs" aria-live="polite">
            {promoError ? (
              <span className="text-danger">{promoError}</span>
            ) : live ? (
              <span className="inline-flex items-center gap-1 text-success">
                <Tag aria-hidden size={12} /> {live.code} applied. The new prices are on the cards.
                <button
                  type="button"
                  className="ml-1 inline-flex items-center text-subtle hover:text-ink"
                  onClick={() => {
                    setPromo("");
                    setApplied(null);
                  }}
                >
                  <X aria-hidden size={12} />
                  <span className="sr-only">Remove promo code</span>
                </button>
              </span>
            ) : (
              <span className="text-subtle">Check a code here before you choose a plan.</span>
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((code: PlanCode) => {
          const l = limits[code];
          if (!l) return null;
          const current = code === plan;
          const popular = code === POPULAR && !current;
          const list = code === "free" ? 0 : priceFor(prices, code, interval);
          const quote = code === "free" ? null : quoteFor(live?.quotes, code, interval);
          const discounted = quote && quote.discount_minor > 0 ? quote : null;
          const pending = open_invoice && open_invoice.plan === code && open_invoice.interval === interval;
          const replaces = open_invoice && !pending && code !== "free";
          return (
            <div
              key={code}
              className={`relative flex flex-col gap-4 rounded-[var(--radius-panel)] border p-5 ${
                current || popular ? "border-accent ring-1 ring-accent" : "border-line"
              }`}
            >
              <div className="flex min-h-6 items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">{PLAN_NAMES[code]}</h3>
                {current ? (
                  <span className="badge badge-accent">Your plan</span>
                ) : popular ? (
                  <span className="badge bg-accent text-white">Most popular</span>
                ) : null}
              </div>

              {/* price block keeps the same height with or without a discount, so cards line up */}
              <div className="flex min-h-14 flex-col justify-end">
                <p className="min-h-5 text-sm text-subtle">
                  {discounted ? (
                    <>
                      <s className="figure">{formatMoney(discounted.list_minor, pay_currency)}</s>{" "}
                      <span className="text-success">{live?.code}</span>
                    </>
                  ) : null}
                </p>
                <p className={`flex items-baseline gap-1 transition-opacity ${checking ? "opacity-50" : ""}`}>
                  {code === "free" ? (
                    <span className="figure text-2xl font-semibold">No charge</span>
                  ) : list === null ? (
                    <span className="text-base font-semibold text-subtle">Not on sale</span>
                  ) : (
                    <>
                      <span className="figure text-2xl font-semibold">{formatMoney(discounted ? discounted.amount_minor : list, pay_currency)}</span>
                      <span className="text-sm text-muted">a {interval}</span>
                    </>
                  )}
                </p>
              </div>

              <ul className="flex flex-col gap-2 border-t border-line pt-4 text-sm text-muted">
                {(["outlets", "staff", "members", "bills_month"] as const).map((k) => (
                  <li key={k} className="flex items-start gap-2">
                    <Check aria-hidden size={16} className="mt-0.5 shrink-0 text-success" />
                    {limitText(k, l[k])}
                  </li>
                ))}
                <li className="flex items-start gap-2">
                  <Check aria-hidden size={16} className="mt-0.5 shrink-0 text-success" />
                  {l.full_history ? "Full history, charts and exports" : "Charts and exports for the last 30 days"}
                </li>
              </ul>

              <div className="mt-auto flex min-h-10 flex-col justify-end gap-1.5">
                {paymentReported && open_invoice && !pending && !(code === "free" && plan === "free") ? (
                  <p className="text-sm text-subtle">You&apos;ve told us you paid {open_invoice.reference}. You can change plan once it&apos;s checked.</p>
                ) : code === "free" ? (
                  plan !== "free" ? (
                    <PlanButton code="free" chosen={chosen} onChoose={setChosen} className="btn-quiet w-full">
                      {paying ? "Move to Free when this period ends" : "Move to Free now"}
                    </PlanButton>
                  ) : (
                    <span className="btn-ghost w-full cursor-default text-subtle">You&apos;re on Free</span>
                  )
                ) : pending ? (
                  <a href="#to-pay" className="btn-quiet w-full">
                    <Clock aria-hidden size={16} /> Payment pending, see above
                  </a>
                ) : paying && PLAN_ORDER.indexOf(code) < PLAN_ORDER.indexOf(plan) ? (
                  <p className="text-sm text-subtle">You can move to {PLAN_NAMES[code]} after {paidUntil ?? "your paid period ends"}.</p>
                ) : list === null ? (
                  <p className="text-sm text-subtle">Not on sale in {pay_currency} right now.</p>
                ) : (
                  <>
                    <PlanButton code={code} chosen={chosen} onChoose={setChosen} className={popular ? "btn w-full" : current ? "btn-quiet w-full" : "btn w-full"}>
                      {replaces
                        ? `Switch invoice to ${PLAN_NAMES[code]}`
                        : current && paying
                          ? `Renew ${PLAN_NAMES[code]}`
                          : `Upgrade to ${PLAN_NAMES[code]}`}
                    </PlanButton>
                    {replaces && <p className="text-center text-xs text-subtle">Replaces invoice {open_invoice.reference}. Already paid it? Press I&apos;ve paid above.</p>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-subtle">
        Choosing a plan makes an invoice. Nothing changes until RewardCard confirms your payment, and you can cancel the invoice
        before you pay.
      </p>
      {result && (result.error ? <FormMessage tone="error">{result.error}</FormMessage> : <FormMessage tone="success">{result.ok}</FormMessage>)}
    </form>
  );
}
