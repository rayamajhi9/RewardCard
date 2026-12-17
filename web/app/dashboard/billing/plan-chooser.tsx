"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { FormMessage } from "@/components/ui/form-message";
import {
  PLAN_NAMES,
  PLAN_ORDER,
  limitText,
  priceFor,
  priceText,
  type BillingOverview,
  type Interval,
  type PlanAllowance,
  type PlanCode,
} from "@/lib/billing";
import { choosePlan } from "./actions";

// a submit button that names the plan; only the pressed one shows the spinner
function PlanButton({ code, chosen, onChoose, className, children }: {
  code: PlanCode; chosen: PlanCode | null; onChoose: (c: PlanCode) => void; className: string; children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  const busy = pending && chosen === code;
  return (
    <button type="submit" name="plan" value={code} className={className} disabled={pending} onClick={() => onChoose(code)}>
      {busy && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
      {busy ? "Saving…" : children}
    </button>
  );
}

type Props = Pick<BillingOverview, "plan" | "state" | "prices" | "pay_currency" | "open_invoice"> & {
  // the last paid day, shown when a smaller plan has to wait for it
  paidUntil?: string;
  // what each plan allows, from the plans table
  limits: Partial<Record<PlanCode, PlanAllowance>>;
};

// Three plan cards with a monthly/yearly switch and a promo code. Choosing a paid
// plan opens an invoice; nothing changes until RewardCard records the payment.
export function PlanChooser({ plan, state, prices, pay_currency, open_invoice, paidUntil, limits }: Props) {
  const [interval, setInterval] = useState<Interval>(open_invoice?.interval ?? "month");
  const [result, action] = useActionState(choosePlan, null);
  const [chosen, setChosen] = useState<PlanCode | null>(null);
  const paying = state === "active" || state === "canceling";

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="interval" value={interval} />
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
            {i === "month" ? "Monthly" : "Yearly (2 months free)"}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((code: PlanCode) => {
          const l = limits[code];
          if (!l) return null;
          const current = code === plan;
          const price = code === "free" ? 0 : priceFor(prices, code, interval);
          return (
            <div
              key={code}
              className={`flex flex-col gap-3 rounded-[var(--radius-panel)] border p-4 ${current ? "border-accent ring-1 ring-accent" : "border-line"}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-semibold">{PLAN_NAMES[code]}</h3>
                {current && <span className="badge badge-accent">Current</span>}
              </div>
              <p className="figure text-base font-semibold">
                {code === "free" ? "No charge" : priceText(price, pay_currency, interval)}
              </p>
              <ul className="flex flex-col gap-1.5 text-sm text-muted">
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
              <div className="mt-auto">
                {code === "free" ? (
                  plan !== "free" && (
                    <PlanButton code="free" chosen={chosen} onChoose={setChosen} className="btn-quiet w-full">
                      {paying ? "Move to Free when this period ends" : "Move to Free now"}
                    </PlanButton>
                  )
                ) : paying && PLAN_ORDER.indexOf(code) < PLAN_ORDER.indexOf(plan) ? (
                  <p className="text-sm text-subtle">You can move to {PLAN_NAMES[code]} after {paidUntil ?? "your paid period ends"}.</p>
                ) : price === null ? (
                  <p className="text-sm text-subtle">Not on sale in {pay_currency} right now.</p>
                ) : (
                  <PlanButton code={code} chosen={chosen} onChoose={setChosen} className={current ? "btn-quiet w-full" : "btn w-full"}>
                    {current && paying ? `Renew ${PLAN_NAMES[code]}` : `Choose ${PLAN_NAMES[code]}`}
                  </PlanButton>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="max-w-xs">
        <label className="label" htmlFor="b-promo">
          Promo code <span className="text-subtle">(optional)</span>
        </label>
        <input id="b-promo" name="promo" maxLength={30} autoCapitalize="characters" autoComplete="off" className="input" />
        <p className="mt-1 text-xs text-subtle">Applied when you choose Growth or Plus.</p>
      </div>
      {result && (result.error ? <FormMessage tone="error">{result.error}</FormMessage> : <FormMessage tone="success">{result.ok}</FormMessage>)}
    </form>
  );
}
