"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { quoteOrder, recordOrder, type Quote, type RecordResult } from "./actions";
import { formatMoney, formatPoints } from "@/lib/money";
import { Minus, Plus } from "lucide-react";

type Member = { id: string; label: string; points: number };

const BASIS_LABEL: Record<string, string> = {
  lifetime: "Basis 1: total paid",
  order: "Basis 2: this order",
  visits: "Basis 3: visits",
};

function localDate() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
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
  const [search, setSearch] = useState("");
  const [membership, setMembership] = useState(preselect || members[0]?.id || "");
  const [gross, setGross] = useState("");
  // Kept as text so staff can clear the box and type a number; empty means 0.
  const [redeemText, setRedeemText] = useState("");
  const redeem = Math.max(0, Math.floor(Number(redeemText) || 0));
  const setRedeem = (n: number) => setRedeemText(n > 0 ? String(n) : "");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [{ date, time }, setWhen] = useState(localDate);
  const [result, action, pending] = useActionState(async (prev: RecordResult | null, form: FormData) => {
    const r = await recordOrder(prev, form);
    if (r.ok) {
      // clear the bill for the next customer
      setGross("");
      setRedeem(0);
      setQuote(null);
      setWhen(localDate());
      const refInput = formRef.current?.querySelector<HTMLInputElement>("input[name=ref]");
      if (refInput) refInput.value = "";
    }
    return r;
  }, null);
  const formRef = useRef<HTMLFormElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? members.filter((m) => m.label.toLowerCase().includes(q)) : members;
  }, [members, search]);

  const ready = Boolean(membership && gross && Number(gross) > 0);
  const shown = ready ? quote : null;

  // live preview, debounced; results arrive asynchronously from the server
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await quoteOrder(membership, gross, redeem);
      if (cancelled) return;
      if ("error" in r && r.error) {
        setQuoteError(r.error);
        setQuote(null);
      } else if ("quote" in r && r.quote) {
        setQuoteError(null);
        setQuote(r.quote);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [ready, membership, gross, redeem]);

  const maxRedeem = shown ? Math.min(shown.max_bill_points, shown.prior_points + shown.earned_total) : 0;
  const money = (m: number) => formatMoney(m, currency);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form ref={formRef} action={action} className="card flex flex-col gap-4">
        <div>
          <label className="label" htmlFor="search">
            Customer
          </label>
          <input
            id="search"
            className="input mb-2"
            placeholder="Search name, email or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            name="membership"
            className="input"
            value={membership}
            onChange={(e) => setMembership(e.target.value)}
            size={Math.min(6, Math.max(2, filtered.length))}
          >
            {filtered.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({formatPoints(m.points)} pts)
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="date">
              Order date
            </label>
            <input id="date" name="date" type="date" className="input" value={date} onChange={(e) => setWhen({ date: e.target.value, time })} />
          </div>
          <div>
            <label className="label" htmlFor="time">
              Time
            </label>
            <input id="time" name="time" type="time" className="input" value={time} onChange={(e) => setWhen({ date, time: e.target.value })} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="gross">
              Bill amount ({currency})
            </label>
            <input
              id="gross"
              name="gross"
              inputMode="decimal"
              required
              className="input"
              value={gross}
              onChange={(e) => setGross(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="ref">
              Bill no. / note
            </label>
            <input id="ref" name="ref" className="input" placeholder="optional" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="redeem">
            Points to redeem {shown && <>· rate {shown.redeem_rate} pts = {money(100)}</>}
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
                onClick={() => setRedeem(maxRedeem > 0 ? Math.min(maxRedeem, redeem + stepFor(redeem)) : redeem + stepFor(redeem))}
              >
                <Plus aria-hidden size={16} />
              </button>
            </div>
            <button type="button" className="btn-quiet" onClick={() => setRedeem(0)}>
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
            Points spent here come off this bill as a discount. Leave it at 0 if the customer is saving points for a
            reward.
          </p>
        </div>
        <button className="btn" disabled={pending || !shown}>
          {pending ? "Saving…" : "Record order"}
        </button>
        {result?.error && <p className="text-sm text-red-700">{result.error}</p>}
        {result?.ok && (
          <p className="text-sm text-emerald-800">
            Saved {result.ok.ref}: {formatPoints(result.ok.quote.earned_total)} points earned,{" "}
            {formatPoints(result.ok.quote.points_redeemed)} redeemed, paid {money(result.ok.quote.net_minor)}.{" "}
            <Link href={`/dashboard/customers/${membership}`} className="underline">
              Claim a reward for them
            </Link>
          </p>
        )}
      </form>

      <div className="card">
        <h2 className="font-semibold">Bill preview</h2>
        {quoteError && <p className="mt-3 text-sm text-red-700">{quoteError}</p>}
        {!shown ? (
          <p className="mt-3 text-sm text-stone-500">Choose a customer and enter the bill amount.</p>
        ) : (
          <dl className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
            <dt>Gross</dt>
            <dd className="text-right">{money(shown.gross_minor)}</dd>
            <dt>Points discount ({formatPoints(shown.points_redeemed)} pts)</dt>
            <dd className="text-right">−{money(shown.discount_minor)}</dd>
            <dt className="font-semibold">To pay</dt>
            <dd className="text-right text-lg font-semibold">{money(shown.net_minor)}</dd>
            <dt className="col-span-2 mt-3 border-t border-stone-200 pt-3 label">Points statement</dt>
            <dt>Before this order</dt>
            <dd className="text-right">{formatPoints(shown.prior_points)}</dd>
            {Object.entries(shown.earned).map(([k, v]) => (
              <Earned key={k} label={BASIS_LABEL[k] ?? "Points per amount"} points={v.points} />
            ))}
            <dt>Redeemed</dt>
            <dd className="text-right">−{formatPoints(shown.points_redeemed)}</dd>
            <dt className="font-semibold">After this order</dt>
            <dd className="text-right font-semibold">{formatPoints(shown.points_after)}</dd>
            {cheapestReward && shown.points_redeemed > 0 && shown.points_after < cheapestReward.points_cost && (
              <dt role="status" className="col-span-2 mt-3 rounded bg-amber-50 p-2 text-xs text-amber-900">
                Redeeming leaves {formatPoints(shown.points_after)} points, not enough for {cheapestReward.name} (
                {formatPoints(cheapestReward.points_cost)} pts). Without redeeming they would have{" "}
                {formatPoints(shown.points_after + shown.points_redeemed)}.
              </dt>
            )}
            <dt className="col-span-2 mt-3 text-xs text-stone-500">
              Most points this bill can take: {formatPoints(shown.max_bill_points)}. Visits after: {shown.visits_after}.
            </dt>
          </dl>
        )}
      </div>
    </div>
  );
}

// +/- buttons move in sensible jumps: 10 at a time, 100 once past 1,000.
function stepFor(n: number) {
  return n >= 1000 ? 100 : 10;
}

function Earned({ label, points }: { label: string; points: number }) {
  return (
    <>
      <dt className="text-stone-600">+ {label}</dt>
      <dd className="text-right">+{formatPoints(points)}</dd>
    </>
  );
}
