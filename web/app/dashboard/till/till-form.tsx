"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { recordOrder, type Quote, type RecordResult } from "./actions";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatPoints, toMinor } from "@/lib/money";
import { CheckCircle2, Loader2, Minus, Plus } from "lucide-react";

type Member = { id: string; label: string; points: number };

const BASIS_LABEL: Record<string, string> = {
  lifetime: "Total paid so far",
  order: "This order's amount",
  visits: "Visit count",
};

function localDate() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function grossToMinor(gross: string): number | null {
  try {
    const m = toMinor(gross);
    return m > 0 ? m : null;
  } catch {
    return null;
  }
}

export default function TillForm({
  members,
  currency,
  preselect,
  cheapestReward,
}: {
  members: Member[];
  currency: string;
  preselect: string;
  cheapestReward: { name: string; points_cost: number } | null;
}) {
  // The preview asks Supabase directly: one round trip, and no queue behind other
  // server actions. quote_order checks the caller is staff of the member's shop.
  const supabase = useMemo(() => createClient(), []);
  const [search, setSearch] = useState("");
  const [membership, setMembership] = useState(preselect || members[0]?.id || "");
  const [gross, setGross] = useState("");
  // Kept as text so staff can clear the box and type a number; empty means 0.
  const [redeemText, setRedeemText] = useState("");
  const redeem = Math.max(0, Math.floor(Number(redeemText) || 0));
  const setRedeem = (n: number) => setRedeemText(n > 0 ? String(n) : "");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // which inputs the preview on screen was worked out for
  const [answeredKey, setAnsweredKey] = useState("");
  // null means "now": the server stamps the order when it's saved. Staff open
  // "Order time" only to back-date a bill. (Filling the clock in on the server
  // would also show the server's time zone, not the shop's.)
  const [when, setWhen] = useState<{ date: string; time: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const grossRef = useRef<HTMLInputElement>(null);
  const [result, action, pending] = useActionState(async (prev: RecordResult | null, form: FormData) => {
    const r = await recordOrder(prev, form);
    if (r.ok) {
      // clear the bill for the next customer
      setGross("");
      setRedeem(0);
      setQuote(null);
      setWhen(null);
      const refInput = formRef.current?.querySelector<HTMLInputElement>("input[name=ref]");
      if (refInput) refInput.value = "";
      grossRef.current?.focus();
    }
    return r;
  }, null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? members.filter((m) => m.label.toLowerCase().includes(q)) : members;
  }, [members, search]);
  const selected = members.find((m) => m.id === membership) ?? null;

  const grossMinor = grossToMinor(gross);
  const grossInvalid = gross.trim() !== "" && grossMinor === null;
  const ready = Boolean(membership && grossMinor);
  // Keep the last numbers on screen while a new preview loads, so nothing jumps.
  const shown = ready ? quote : null;
  const quoteKey = `${membership}|${grossMinor}|${redeem}`;
  const quoting = ready && answeredKey !== quoteKey;

  // live preview, debounced; a newer keystroke cancels an older answer
  useEffect(() => {
    if (!ready || !grossMinor) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("quote_order", {
        p_membership: membership,
        p_gross_minor: grossMinor,
        p_redeem_points: redeem,
      });
      if (cancelled) return;
      setAnsweredKey(`${membership}|${grossMinor}|${redeem}`);
      if (error) {
        setQuoteError(error.message);
        setQuote(null);
      } else {
        setQuoteError(null);
        setQuote(data as Quote);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [supabase, ready, membership, grossMinor, redeem]);

  const maxRedeem = shown ? Math.min(shown.max_bill_points, shown.prior_points + shown.earned_total) : 0;
  const money = (m: number) => formatMoney(m, currency);
  const blocker = !membership
    ? "Choose a customer"
    : !gross.trim()
      ? "Enter the bill amount"
      : grossInvalid
        ? "Bill amount isn't a valid number"
        : null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <form ref={formRef} action={action} className="card flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="label">Customer</legend>
          <input
            id="search"
            type="search"
            aria-label="Search customers"
            className="input"
            placeholder="Search name, email or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {filtered.length === 0 ? (
            <p className="rounded-[var(--radius-control)] border border-dashed border-line-input p-3 text-sm text-muted">
              No customer matches “{search}”.{" "}
              <Link href="/dashboard/customers" className="underline">
                Add one
              </Link>
            </p>
          ) : (
            <select
              name="membership"
              aria-label="Customer"
              className="input"
              value={membership}
              onChange={(e) => setMembership(e.target.value)}
              size={Math.min(6, Math.max(2, filtered.length))}
            >
              {filtered.map((m) => (
                <option key={m.id} value={m.id} className="rounded px-1 py-1">
                  {m.label} ({formatPoints(m.points)} pts)
                </option>
              ))}
            </select>
          )}
          {selected && (
            <p className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-accent-soft px-3 py-2 text-sm">
              <span className="truncate font-medium text-ink">{selected.label}</span>
              <span className="shrink-0 tabular-nums text-muted">{formatPoints(selected.points)} pts</span>
            </p>
          )}
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="gross">
              Bill amount ({currency})
            </label>
            <input
              ref={grossRef}
              id="gross"
              name="gross"
              inputMode="decimal"
              autoComplete="off"
              required
              aria-invalid={grossInvalid || undefined}
              className="input text-base font-medium tabular-nums aria-[invalid]:border-danger"
              placeholder="0.00"
              value={gross}
              onChange={(e) => setGross(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="ref">
              Bill no. / note
            </label>
            <input id="ref" name="ref" className="input" placeholder="Optional" autoComplete="off" />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="redeem">
            Points to redeem{" "}
            {shown && (
              <span className="normal-case">
                · {shown.redeem_rate} pts = {money(100)}
              </span>
            )}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-stretch">
              <button
                type="button"
                className="btn-quiet rounded-r-none px-2.5"
                aria-label="Fewer points"
                disabled={redeem <= 0}
                onClick={() => setRedeem(redeem - stepFor(redeem))}
              >
                <Minus aria-hidden size={16} />
              </button>
              <input
                id="redeem"
                name="redeem"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="0"
                aria-describedby="redeem-help"
                className="input w-28 rounded-none border-x-0 text-center tabular-nums"
                value={redeemText}
                onChange={(e) => setRedeemText(e.target.value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, ""))}
                onFocus={(e) => e.target.select()}
                onBlur={() => maxRedeem > 0 && redeem > maxRedeem && setRedeem(maxRedeem)}
              />
              <button
                type="button"
                className="btn-quiet rounded-l-none px-2.5"
                aria-label="More points"
                disabled={maxRedeem > 0 && redeem >= maxRedeem}
                onClick={() =>
                  setRedeem(maxRedeem > 0 ? Math.min(maxRedeem, redeem + stepFor(redeem)) : redeem + stepFor(redeem))
                }
              >
                <Plus aria-hidden size={16} />
              </button>
            </div>
            <button type="button" className="btn-quiet" disabled={redeem === 0} onClick={() => setRedeem(0)}>
              None
            </button>
            <button type="button" className="btn-quiet" disabled={!maxRedeem} onClick={() => setRedeem(maxRedeem)}>
              Max ({formatPoints(maxRedeem)})
            </button>
          </div>
          {maxRedeem > 0 && redeem > maxRedeem && (
            <p role="alert" className="mt-1 text-xs text-danger">
              This bill can take at most {formatPoints(maxRedeem)} points.
            </p>
          )}
          <p id="redeem-help" className="mt-1 text-xs text-subtle">
            Points spent here come off this bill. Leave it at 0 if the customer is saving for a reward.
          </p>
        </div>

        <details
          className="text-sm"
          onToggle={(e) => {
            if (e.currentTarget.open && !when) setWhen(localDate());
          }}
        >
          <summary className="min-h-10 cursor-pointer select-none py-2 text-muted hover:text-ink">
            Order time: {when ? `${when.date} ${when.time}` : "now"} <span className="text-subtle">· change</span>
          </summary>
          {when && (
            <div className="mt-1 grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="date">
                  Order date
                </label>
                <input
                  id="date"
                  name="date"
                  type="date"
                  className="input"
                  value={when.date}
                  onChange={(e) => setWhen({ ...when, date: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="time">
                  Time
                </label>
                <input
                  id="time"
                  name="time"
                  type="time"
                  className="input"
                  value={when.time}
                  onChange={(e) => setWhen({ ...when, time: e.target.value })}
                />
              </div>
            </div>
          )}
        </details>

        {/* The total sits right above the button on phones, where the preview card is off screen. */}
        <div className="flex items-baseline justify-between border-t border-line pt-4 lg:hidden" aria-hidden>
          <span className="text-sm text-muted">
            To pay
            {shown && <span className="text-success"> · earns +{formatPoints(shown.earned_total)} pts</span>}
          </span>
          <span className={`text-xl font-semibold tabular-nums transition-opacity ${quoting ? "opacity-50" : ""}`}>
            {shown ? money(shown.net_minor) : "—"}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <button
            className="btn min-h-12 text-base"
            disabled={pending || Boolean(blocker)}
            aria-describedby="record-hint"
          >
            {pending ? (
              <>
                <Loader2 aria-hidden size={18} className="animate-spin motion-reduce:animate-none" /> Saving…
              </>
            ) : (
              <>
                Record order
                {shown && !quoting && <span className="hidden lg:inline">· {money(shown.net_minor)}</span>}
              </>
            )}
          </button>
          <p id="record-hint" className="text-center text-xs text-subtle" aria-live="polite">
            {blocker ?? (pending ? "Saving the order…" : "Points are worked out again when you save.")}
          </p>
        </div>

        {result?.error && (
          <p
            role="alert"
            className="rounded-[var(--radius-control)] border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
          >
            {result.error}
          </p>
        )}
        {result?.ok && !pending && (
          <div role="status" className="flex gap-3 rounded-[var(--radius-control)] bg-accent-soft p-3 text-sm text-ink">
            <CheckCircle2 aria-hidden size={20} className="mt-0.5 shrink-0 text-success" />
            <p>
              <span className="font-medium">Saved {result.ok.ref}.</span> Paid {money(result.ok.quote.net_minor)},{" "}
              {formatPoints(result.ok.quote.earned_total)} points earned
              {result.ok.quote.points_redeemed > 0 && `, ${formatPoints(result.ok.quote.points_redeemed)} redeemed`}.{" "}
              <Link href={`/dashboard/customers/${membership}`} className="font-medium underline">
                Claim a reward for them
              </Link>
            </p>
          </div>
        )}
      </form>

      <BillPreview
        shown={shown}
        quoting={quoting}
        quoteError={quoteError}
        hasGross={Boolean(grossMinor)}
        money={money}
        cheapestReward={cheapestReward}
      />
    </div>
  );
}

function BillPreview({
  shown,
  quoting,
  quoteError,
  hasGross,
  money,
  cheapestReward,
}: {
  shown: Quote | null;
  quoting: boolean;
  quoteError: string | null;
  hasGross: boolean;
  money: (m: number) => string;
  cheapestReward: { name: string; points_cost: number } | null;
}) {
  const short = shown && cheapestReward && shown.points_redeemed > 0 && shown.points_after < cheapestReward.points_cost;
  return (
    <section
      aria-labelledby="preview-title"
      aria-busy={quoting}
      className="card flex flex-col gap-4 lg:sticky lg:top-6"
    >
      <div className="flex items-center justify-between">
        <h2 id="preview-title" className="font-semibold">
          Bill preview
        </h2>
        {quoting && (
          <span className="flex items-center gap-1.5 text-xs text-subtle">
            <Loader2 aria-hidden size={14} className="animate-spin motion-reduce:animate-none" /> Updating
          </span>
        )}
      </div>

      {quoteError && (
        <p role="alert" className="text-sm text-danger">
          {quoteError}
        </p>
      )}

      {!shown ? (
        quoting ? (
          <div className="flex flex-col gap-3" aria-hidden>
            <div className="skeleton h-16" />
            <div className="skeleton h-4 w-2/3" />
            <div className="skeleton h-4 w-1/2" />
            <div className="skeleton h-4 w-3/5" />
          </div>
        ) : (
          <p className="rounded-[var(--radius-control)] border border-dashed border-line-input p-4 text-sm text-muted">
            {hasGross ? "Choose a customer to see the bill." : "Enter the bill amount to see what they pay and earn."}
          </p>
        )
      ) : (
        <div className={`flex flex-col gap-4 transition-opacity ${quoting ? "opacity-60" : ""}`}>
          <div className="rounded-[var(--radius-control)] bg-surface-muted p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-subtle">To pay</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">{money(shown.net_minor)}</p>
            <p className="mt-1 text-sm font-medium text-success">Earns +{formatPoints(shown.earned_total)} pts</p>
          </div>

          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm tabular-nums">
            <dt className="text-muted">Bill amount</dt>
            <dd className="text-right">{money(shown.gross_minor)}</dd>
            <dt className="text-muted">Points discount ({formatPoints(shown.points_redeemed)} pts)</dt>
            <dd className="text-right">−{money(shown.discount_minor)}</dd>
          </dl>

          <div className="border-t border-line pt-4">
            <h3 className="label">Points</h3>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm tabular-nums">
              <dt className="text-muted">Before this order</dt>
              <dd className="text-right">{formatPoints(shown.prior_points)}</dd>
              {Object.entries(shown.earned).map(([k, v]) => (
                <Earned key={k} label={BASIS_LABEL[k] ?? "Points per amount"} points={v.points} />
              ))}
              {shown.points_redeemed > 0 && (
                <>
                  <dt className="text-muted">Redeemed</dt>
                  <dd className="text-right text-danger">−{formatPoints(shown.points_redeemed)}</dd>
                </>
              )}
              <div className="col-span-2 border-t border-line" />
              <dt className="font-semibold">After this order</dt>
              <dd className="text-right font-semibold">{formatPoints(shown.points_after)}</dd>
            </dl>
          </div>

          {short && (
            <p role="status" className="rounded-[var(--radius-control)] bg-warning-soft p-3 text-xs text-warning">
              Redeeming leaves {formatPoints(shown.points_after)} points, not enough for {cheapestReward!.name} (
              {formatPoints(cheapestReward!.points_cost)} pts). Without redeeming they would have{" "}
              {formatPoints(shown.points_after + shown.points_redeemed)}.
            </p>
          )}

          <p className="text-xs text-subtle">
            Most points this bill can take: {formatPoints(shown.max_bill_points)}. Visit number after this order:{" "}
            {shown.visits_after}.
          </p>
        </div>
      )}
    </section>
  );
}

// +/- buttons move in sensible jumps: 10 at a time, 100 once past 1,000.
function stepFor(n: number) {
  return n >= 1000 ? 100 : 10;
}

function Earned({ label, points }: { label: string; points: number }) {
  return (
    <>
      <dt className="text-muted">+ {label}</dt>
      <dd className="text-right text-success">+{formatPoints(points)}</dd>
    </>
  );
}
