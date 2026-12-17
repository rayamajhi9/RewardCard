"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { commitSale, voidSale, type RewardOption, type SaleQuote, type SaleResult, type VoucherOption } from "./actions";
import { createClient } from "@/lib/supabase/client";
import { Scanner, useCameraSupported } from "./scan-card";
import { PhoneLinkOffer } from "./phone-link-offer";
import { formatCardCode, parseCardCode } from "@/lib/card-code";
import { formatMoney, formatPoints, toMinor } from "@/lib/money";
import { CheckCircle2, Keyboard, Loader2, Lock, ScanLine, Search, Ticket, X } from "lucide-react";

export type Member = { id: string; name: string; contact: string; points: number };

type SearchRow = { id: string; name: string | null; email: string | null; phone: string | null; points_balance: number };
const toMember = (r: SearchRow): Member => ({
  id: r.id,
  name: r.name || "Unnamed member",
  contact: r.phone ?? r.email ?? "",
  points: r.points_balance,
});
type PointsMode = "none" | "25" | "50" | "max" | "custom";
type Pick = { reward: string | null; voucher: string | null };

const NO_PICK: Pick = { reward: null, voucher: null };
const MAX = 2147483647;
const VOUCHER_CODE = /^[0-9a-f]{8}$/i;
const SHOWN_REWARDS = 4;

function grossToMinor(gross: string, currency: string): number | null {
  try {
    const m = toMinor(gross, currency);
    return m > 0 ? m : null;
  } catch {
    return null;
  }
}

// a bill number that makes a double tap or a retry safe; staff can type their own
function newSaleRef() {
  return `T-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function localDate() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export default function TillForm({
  merchantId,
  members,
  currency,
  preselect,
  canVoid,
  outlets,
  fixedOutlet,
}: {
  merchantId: string;
  members: Member[];
  currency: string;
  preselect: string;
  canVoid: boolean;
  outlets: { id: string; name: string }[];
  fixedOutlet: string | null;
}) {
  // Quotes go straight to Supabase: one round trip per change. quote_sale
  // checks the caller is staff of the customer's shop.
  const supabase = useMemo(() => createClient(), []);
  const money = (m: number) => formatMoney(m, currency);

  const [search, setSearch] = useState("");
  const [membership, setMembership] = useState(preselect);
  // customers found by the database search, and the one picked (who may not be in the first page)
  const [found, setFound] = useState<{ q: string; rows: Member[] } | null>(null);
  const [picked, setPicked] = useState<Member | null>(null);
  const [gross, setGross] = useState("");
  const [pick, setPick] = useState<Pick>(NO_PICK);
  const [lossOk, setLossOk] = useState<string | null>(null); // reward whose lost value staff accepted
  const [mode, setMode] = useState<PointsMode>("none");
  const [customText, setCustomText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [billNo, setBillNo] = useState("");
  // which outlet this till is at: the cashier's own, the only one, or picked (remembered on this device)
  const outletKey = `rewardcard-till-outlet:${merchantId}`;
  const [pickedOutlet, setPickedOutlet] = useState<string>("");
  useEffect(() => {
    const saved = window.localStorage.getItem(outletKey) ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device's storage
    if (outlets.some((o) => o.id === saved)) setPickedOutlet(saved);
  }, [outletKey, outlets]);
  const outlet = fixedOutlet ?? (outlets.length === 1 ? outlets[0].id : pickedOutlet || null);
  function pickOutlet(id: string) {
    setPickedOutlet(id);
    window.localStorage.setItem(outletKey, id);
  }
  const [saleRef, setSaleRef] = useState(newSaleRef);
  const [when, setWhen] = useState<{ date: string; time: string } | null>(null);
  const [quote, setQuote] = useState<SaleQuote | null>(null);
  const [answeredKey, setAnsweredKey] = useState("");
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [codeMiss, setCodeMiss] = useState<string | null>(null);
  // how staff find the customer: type (or a USB scanner) or the device's camera
  const [lookup, setLookup] = useState<"type" | "scan">("type");
  const cameraOk = useCameraSupported();
  const [saving, startSaving] = useTransition();
  const [last, setLast] = useState<{ sale: SaleResult; name: string } | null>(null);
  const [voidState, setVoidState] = useState<"idle" | "asking" | "done" | string>("idle");
  const [voiding, startVoiding] = useTransition();

  const searchRef = useRef<HTMLInputElement>(null);
  const grossRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const member =
    (picked?.id === membership ? picked : null) ??
    members.find((m) => m.id === membership) ??
    found?.rows.find((m) => m.id === membership) ??
    null;
  const grossMinor = grossToMinor(gross, currency);
  const grossInvalid = gross.trim() !== "" && grossMinor === null;
  const ready = Boolean(member && grossMinor);

  // the quote on screen belongs to this customer and bill
  const shown = ready && quote && quote.membership_id === membership ? quote : null;
  const rate = shown?.redeem_rate ?? 20;
  const pickKey = `${pick.reward ?? ""}|${pick.voucher ?? ""}`;
  // 25% / 50% are of the Max the current reward choice allows
  const maxForPick = shown && `${shown.reward_id ?? ""}|${shown.voucher_id ?? ""}` === pickKey ? shown.max_points : null;
  const requested =
    mode === "none"
      ? 0
      : mode === "max"
        ? MAX
        : mode === "custom"
          ? Math.max(0, Math.floor(Number(customText) || 0))
          : maxForPick === null
            ? 0
            : Math.floor((maxForPick * Number(mode)) / 100 / rate) * rate;
  const quoteKey = `${membership}|${grossMinor}|${pickKey}|${requested}|${nonce}`;
  const quoting = ready && answeredKey !== quoteKey;

  useEffect(() => {
    if (!ready || !grossMinor) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("quote_sale", {
        p_membership: membership,
        p_gross_minor: grossMinor,
        p_reward: pick.reward,
        p_voucher: pick.voucher,
        p_redeem_points: requested,
      });
      if (cancelled) return;
      setAnsweredKey(quoteKey);
      if (error) {
        // a reward that no longer fits this bill: drop it and quote again
        if (pick.reward || pick.voucher) {
          setNotice(error.message);
          setPick(NO_PICK);
        } else {
          setQuoteError(error.message);
        }
      } else {
        setQuoteError(null);
        setQuote(data as SaleQuote);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [supabase, ready, membership, grossMinor, pick, requested, quoteKey]);

  // ------------------------------------------------------------ customer
  // the first page of customers is already on screen; anything typed is searched in the
  // database, so shops with more than one page of customers can find everyone
  const query = search.trim();
  useEffect(() => {
    if (!query) return;
    let live = true;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc("search_members", {
        p_merchant: merchantId,
        p_query: query,
        p_limit: 8,
      });
      if (live && !error) setFound({ q: query, rows: ((data ?? []) as SearchRow[]).map(toMember) });
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [supabase, merchantId, query]);

  const matches = useMemo(() => {
    const q = query.toLowerCase();
    if (!q) return members.slice(0, 8);
    if (found?.q === query) return found.rows;
    // until the search answers, filter what is already loaded
    const digits = q.replace(/\D/g, "");
    return members
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.contact.toLowerCase().includes(q) ||
          (digits.length >= 3 && m.contact.replace(/\D/g, "").includes(digits)),
      )
      .slice(0, 8);
  }, [members, query, found]);

  // a customer who isn't loaded yet (e.g. found by voucher code)
  async function fetchMember(id: string) {
    const { data } = await supabase.rpc("search_members", { p_merchant: merchantId, p_membership: id, p_limit: 1 });
    const row = ((data ?? []) as SearchRow[])[0];
    if (row) setPicked(toMember(row));
  }

  function choose(id: string, voucher: string | null = null) {
    const known = matches.find((m) => m.id === id) ?? members.find((m) => m.id === id) ?? null;
    setPicked(known);
    if (!known) void fetchMember(id);
    setMembership(id);
    setSearch("");
    setCodeMiss(null);
    setPick(voucher ? { reward: null, voucher } : NO_PICK);
    setMode("none");
    setCustomText("");
    setNotice(null);
    setQuoteError(null);
    setVoidState("idle");
    requestAnimationFrame(() => grossRef.current?.focus());
  }

  async function onSearchEnter(scanned?: string) {
    const text = (scanned ?? search).trim();
    if (VOUCHER_CODE.test(text)) {
      const { data, error } = await supabase.rpc("till_find_voucher", { p_merchant: merchantId, p_code: text });
      const found = data as { membership_id: string; voucher_id: string; status: string } | null;
      if (!error && found) {
        if (found.status === "available") {
          choose(found.membership_id, found.voucher_id);
          setNotice(`Voucher ${text.toUpperCase()} applied.`);
        } else {
          choose(found.membership_id);
          setNotice(`Voucher ${text.toUpperCase()} is ${found.status} and can't be used.`);
        }
        return;
      }
    }
    const code = parseCardCode(text);
    if (code) {
      const { data, error } = await supabase
        .from("memberships")
        .select("id")
        .eq("merchant_id", merchantId)
        .eq("card_code", code)
        .maybeSingle();
      if (error) {
        setCodeMiss("The code couldn't be checked. Try again.");
        return;
      }
      if (data) return choose(data.id);
      // A code with digits is never a name: don't let Enter open whoever's phone
      // happens to contain those digits. All letters may be a name ("SHRESTHA").
      if (scanned || /\d/.test(code)) {
        setCodeMiss(`No card here has the code ${formatCardCode(code)}.`);
        return;
      }
    }
    if (!scanned && matches[0]) choose(matches[0].id);
  }

  function resetSale() {
    setMembership("");
    setGross("");
    setPick(NO_PICK);
    setLossOk(null);
    setMode("none");
    setCustomText("");
    setShowAll(false);
    setBillNo("");
    setSaleRef(newSaleRef());
    setWhen(null);
    setQuote(null);
    setNotice(null);
    setQuoteError(null);
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  // ------------------------------------------------------------ choices
  function toggleReward(r: RewardOption) {
    setNotice(null);
    if (pick.reward === r.id) return setPick(NO_PICK);
    if (r.status !== "available") return;
    if (r.value_lost_minor > 0 && lossOk !== r.id) return setLossOk(r.id); // second tap applies it
    setPick({ reward: r.id, voucher: null });
  }
  function toggleVoucher(v: VoucherOption) {
    setNotice(null);
    setPick(pick.voucher === v.id ? NO_PICK : { reward: null, voucher: v.id });
  }

  const rewards = useMemo(() => {
    if (!shown) return [];
    const order = { available: 0, locked: 1, min_bill: 2, bill_too_small: 3, out_of_stock: 4 } as const;
    const valuePerPoint = (r: RewardOption) => r.discount_minor / r.points_cost;
    return [...shown.rewards].sort(
      (a, b) => order[a.status] - order[b.status] || valuePerPoint(b) - valuePerPoint(a) || a.points_cost - b.points_cost,
    );
  }, [shown]);
  const bestValue = rewards.find((r) => r.status === "available" && r.discount_minor > 0)?.id ?? null;
  const visibleRewards = showAll ? rewards : rewards.slice(0, SHOWN_REWARDS);

  // ------------------------------------------------------------ confirm
  const blocker = !outlet && outlets.length > 1
    ? "Choose the outlet this till is at"
    : !member
    ? "Find the customer first"
    : !gross.trim()
      ? "Enter the bill amount"
      : grossInvalid
        ? "The bill amount isn't a valid number"
        : quoteError
          ? quoteError
          : null;
  const canConfirm = !blocker && Boolean(shown) && !quoting && !saving;

  function confirm() {
    if (!canConfirm || !shown || !member || !grossMinor) return;
    const name = member.name;
    startSaving(async () => {
      const r = await commitSale({
        membership,
        grossMinor,
        ref: billNo.trim() || saleRef,
        outlet,
        reward: pick.reward,
        voucher: pick.voucher,
        redeem: shown.points_redeemed,
        quoteHash: shown.quote_hash,
        date: when?.date,
        time: when?.time,
      });
      if (r.stale) {
        setNotice(r.error ?? null);
        setNonce((n) => n + 1);
      } else if (r.error) {
        setNotice(r.error);
      } else if (r.ok) {
        setLast({ sale: r.ok, name });
        setVoidState("idle");
        resetSale();
      }
    });
  }

  function onVoid() {
    if (!last) return;
    if (voidState !== "asking") return setVoidState("asking");
    startVoiding(async () => {
      const r = await voidSale(last.sale.order_id);
      setVoidState(r.error ?? "done");
    });
  }

  const readback = shown ? readBack(shown, money) : null;

  return (
    <div className="flex flex-col gap-4">
      {last && <LastSale last={last} money={money} canVoid={canVoid} voidState={voidState} voiding={voiding} onVoid={onVoid} />}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        {/* ---------------------------------------------------- who */}
        <section aria-label="Customer and bill" className="flex flex-col gap-4">
          {!member ? (
            <div className="card flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <label className="label mb-0" htmlFor="till-search">
                  Customer
                </label>
                <div role="group" aria-label="Find the customer by" className="inline-flex rounded-[var(--radius-control)] border border-line p-0.5">
                  <button
                    type="button"
                    aria-pressed={lookup === "type"}
                    onClick={() => {
                      setLookup("type");
                      requestAnimationFrame(() => searchRef.current?.focus());
                    }}
                    className={`flex min-h-9 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-3 text-sm ${
                      lookup === "type" ? "bg-accent text-on-accent" : "text-muted hover:bg-surface-muted"
                    }`}
                  >
                    <Keyboard aria-hidden size={16} /> Type
                  </button>
                  <button
                    type="button"
                    aria-pressed={lookup === "scan"}
                    onClick={() => {
                      setLookup("scan");
                      setCodeMiss(null);
                    }}
                    className={`flex min-h-9 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-3 text-sm ${
                      lookup === "scan" ? "bg-accent text-on-accent" : "text-muted hover:bg-surface-muted"
                    }`}
                  >
                    <ScanLine aria-hidden size={16} /> Scan QR
                  </button>
                </div>
              </div>
              {lookup === "scan" ? (
                cameraOk ? (
                  <div className="flex flex-col gap-2">
                    <Scanner
                      onCode={(c) => {
                        setLookup("type");
                        setSearch(c);
                        setCodeMiss(null);
                        void onSearchEnter(c);
                      }}
                    />
                    <p className="text-xs text-subtle">Point the camera at the QR code on the customer&apos;s card.</p>
                  </div>
                ) : (
                  <p className="rounded-[var(--radius-control)] border border-dashed border-line-input p-3 text-sm text-muted">
                    This browser can&apos;t open the camera here. Open the Till on the https site, or choose Type and enter the code.
                  </p>
                )
              ) : (
                <>
              <div className="relative">
                <Search aria-hidden size={16} className="pointer-events-none absolute left-3 top-3 text-subtle" />
                <input
                  ref={searchRef}
                  id="till-search"
                  type="search"
                  autoFocus
                  autoComplete="off"
                  className="input pl-9"
                  placeholder="Card code, voucher, phone or name"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setCodeMiss(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void onSearchEnter();
                    }
                  }}
                />
              </div>
              {matches.length === 0 ? (
                <p className="rounded-[var(--radius-control)] border border-dashed border-line-input p-3 text-sm text-muted">
                  No customer matches “{search}”.{" "}
                  <Link href="/dashboard/customers" className="underline">
                    Add one
                  </Link>
                </p>
              ) : (
                <ul className="flex flex-col gap-1" aria-label="Matching customers">
                  {matches.map((m, i) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => choose(m.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 py-2 text-left text-sm hover:bg-surface-muted active:bg-line ${
                          i === 0 && search ? "bg-accent-soft" : ""
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{m.name}</span>
                          <span className="block truncate text-xs text-subtle">{m.contact}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-muted">{formatPoints(m.points)} pts</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {codeMiss && (
                <p role="alert" className="text-sm text-danger">
                  {codeMiss}
                </p>
              )}
              {search && matches[0] && <p className="text-xs text-subtle">Enter picks the first match.</p>}
                </>
              )}
            </div>
          ) : (
            <div className="card flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-ink">{member.name}</p>
                  <p className="truncate text-xs text-subtle">{member.contact}</p>
                </div>
                <button type="button" className="btn-quiet min-h-8 px-2 text-xs" onClick={resetSale}>
                  <X aria-hidden size={14} /> Change
                </button>
              </div>
              <p className="mt-3 flex items-baseline gap-2 text-points-ink">
                <span aria-hidden className="size-3 self-center rounded-full bg-points ring-1 ring-points-ink/30" />
                <span className="figure text-[40px] leading-none">{formatPoints(shown?.prior_points ?? member.points)}</span>
                <span className="text-base font-medium text-muted">pts</span>
              </p>
            </div>
          )}
          {member && (
            <PhoneLinkOffer
              key={member.id}
              supabase={supabase}
              merchantId={merchantId}
              membershipId={member.id}
              onLinked={() => void fetchMember(member.id)}
            />
          )}

          {(fixedOutlet || outlets.length > 1) && (
            <div className="card flex items-center gap-3 py-3">
              <label className="label mb-0 shrink-0" htmlFor="till-outlet">
                Outlet
              </label>
              {fixedOutlet ? (
                <span id="till-outlet" className="text-sm font-medium">
                  {outlets.find((o) => o.id === fixedOutlet)?.name ?? "Your outlet"}
                </span>
              ) : (
                <select
                  id="till-outlet"
                  className="input"
                  value={pickedOutlet}
                  aria-invalid={!pickedOutlet || undefined}
                  onChange={(e) => pickOutlet(e.target.value)}
                >
                  <option value="" disabled>
                    Choose…
                  </option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="card">
            <label className="label" htmlFor="gross">
              Bill amount ({currency})
            </label>
            <input
              ref={grossRef}
              id="gross"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={grossInvalid || undefined}
              disabled={!member}
              className="input min-h-14 text-2xl font-semibold tabular-nums aria-[invalid]:border-danger"
              placeholder="0.00"
              value={gross}
              onChange={(e) => setGross(e.target.value.replace(/[^0-9.,]/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  confirmRef.current?.focus();
                }
              }}
            />
            <p className="mt-2 text-xs text-subtle">Enter moves to Confirm.</p>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer select-none py-1 text-muted hover:text-ink">
                Bill no. and time <span className="text-subtle">(optional)</span>
              </summary>
              <div className="mt-2 grid gap-3">
                <div>
                  <label className="label" htmlFor="ref">
                    Bill no. / note
                  </label>
                  <input
                    id="ref"
                    className="input"
                    placeholder="From the POS"
                    autoComplete="off"
                    value={billNo}
                    onChange={(e) => setBillNo(e.target.value)}
                  />
                </div>
                {when ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label" htmlFor="date">
                        Order date
                      </label>
                      <input
                        id="date"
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
                        type="time"
                        className="input"
                        value={when.time}
                        onChange={(e) => setWhen({ ...when, time: e.target.value })}
                      />
                    </div>
                  </div>
                ) : (
                  <button type="button" className="btn-quiet justify-self-start" onClick={() => setWhen(localDate())}>
                    Back-date this bill
                  </button>
                )}
              </div>
            </details>
          </div>
        </section>

        {/* ---------------------------------------------------- choices */}
        <section aria-labelledby="choices-title" aria-busy={quoting} className="card flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <h2 id="choices-title" className="font-semibold">
              Use points today?
            </h2>
            {quoting && (
              <span className="flex items-center gap-1.5 text-xs text-subtle">
                <Loader2 aria-hidden size={14} className="animate-spin motion-reduce:animate-none" /> Updating
              </span>
            )}
          </div>

          {notice && (
            <p role="status" className="rounded-[var(--radius-control)] bg-warning-soft p-3 text-sm text-warning">
              {notice}
            </p>
          )}

          {!shown ? (
            quoting ? (
              <div className="flex flex-col gap-3" aria-hidden>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="skeleton h-24" />
                  <div className="skeleton h-24" />
                  <div className="skeleton h-24" />
                </div>
                <div className="skeleton h-10" />
              </div>
            ) : (
              <p className="rounded-[var(--radius-control)] border border-dashed border-line-input p-4 text-sm text-muted">
                {!member
                  ? "Find the customer, then enter the bill. Their rewards show here."
                  : "Enter the bill to see what they can use."}
              </p>
            )
          ) : (
            <div className={`flex flex-col gap-5 transition-opacity ${quoting ? "opacity-60" : ""}`}>
              {(shown.vouchers.length > 0 || rewards.length > 0) && (
                <div>
                  <h3 className="label">
                    Rewards <span className="font-normal text-subtle">(one per bill)</span>
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {shown.vouchers.map((v) => (
                      <VoucherCard
                        key={v.id}
                        v={v}
                        selected={pick.voucher === v.id}
                        money={money}
                        onClick={() => toggleVoucher(v)}
                      />
                    ))}
                    {visibleRewards.map((r) => (
                      <RewardCard
                        key={r.id}
                        r={r}
                        selected={pick.reward === r.id}
                        best={r.id === bestValue}
                        askingLoss={lossOk === r.id && pick.reward !== r.id}
                        money={money}
                        onClick={() => toggleReward(r)}
                      />
                    ))}
                  </div>
                  {rewards.length > SHOWN_REWARDS && (
                    <button type="button" className="mt-2 text-sm text-muted underline" onClick={() => setShowAll(!showAll)}>
                      {showAll ? "Fewer rewards" : `More rewards (${rewards.length - SHOWN_REWARDS})`}
                    </button>
                  )}
                  {shown.expired.length > 0 && (
                    <details className="mt-2 text-xs text-subtle">
                      <summary className="cursor-pointer select-none">Expired ({shown.expired.length})</summary>
                      <ul className="mt-1 flex flex-col gap-0.5">
                        {shown.expired.map((x) => (
                          <li key={x.code}>
                            {x.name} · {x.code} · expired {new Date(x.expires_at).toLocaleDateString()}
                            {x.points_returned ? " · points returned" : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}

              <div>
                <h3 className="label">
                  Points discount{" "}
                  <span className="font-normal text-subtle">
                    ({rate} pts = {money(100)})
                  </span>
                </h3>
                <div
                  role="radiogroup"
                  aria-label="Points to spend"
                  className="grid grid-cols-5 overflow-hidden rounded-[var(--radius-control)] border border-line-input"
                >
                  {(["none", "25", "50", "max", "custom"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mode === m}
                      disabled={m !== "none" && m !== "custom" && shown.max_points === 0}
                      onClick={() => setMode(m)}
                      className={`min-h-11 border-l border-line-input text-sm first:border-l-0 transition-colors active:bg-line disabled:opacity-40 ${
                        mode === m
                          ? "bg-accent-soft font-semibold text-ink shadow-[inset_0_0_0_2px_var(--color-accent)]"
                          : "bg-surface text-ink hover:bg-surface-muted"
                      }`}
                    >
                      {m === "none" ? "None" : m === "max" ? "Max" : m === "custom" ? "Custom" : `${m}%`}
                    </button>
                  ))}
                </div>
                {mode === "custom" && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      aria-label="Points to spend"
                      inputMode="numeric"
                      autoFocus
                      autoComplete="off"
                      className="input w-32 tabular-nums"
                      placeholder="0"
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, ""))}
                    />
                    <span className="text-sm text-muted">pts</span>
                  </div>
                )}
                <p className="mt-2 text-xs text-subtle">
                  {shown.max_points > 0
                    ? `Max = ${formatPoints(shown.max_points)} pts = ${money(shown.max_points_discount_minor)} off${
                        shown.reward_cost ? " (after the reward)" : ""
                      }. Spent in whole ${currency === "NPR" ? "rupees" : `${currency} units`}.`
                    : `Not enough points for a discount on this bill (${rate} pts = ${money(100)}).`}
                  {mode === "custom" &&
                    requested > shown.points_redeemed &&
                    ` ${formatPoints(requested)} is more than this bill takes.`}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ---------------------------------------------------- outcome */}
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] z-10 drop-shadow-[0_6px_14px_rgb(27_31_59/0.16)] lg:bottom-4">
        <section
          aria-label="Total and confirm"
          className="stub-top rounded-b-[var(--radius-panel)] bg-surface p-3 pt-5 sm:p-4 sm:pt-6"
        >
          <div className="flex flex-col gap-2 sm:gap-3 lg:flex-row lg:items-center">
            <div className={`flex min-w-0 flex-1 flex-col gap-2 transition-opacity ${quoting ? "opacity-60" : ""}`}>
              <p className="hidden text-sm text-ink sm:block" aria-live="polite">
                {readback ?? <span className="text-muted">{blocker ?? "Working out the bill…"}</span>}
              </p>
              {shown && (
                <dl className="flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
                  <Figure label="Bill" value={money(shown.gross_minor)} wide />
                  {shown.reward_discount_minor > 0 && <Figure label="Reward" value={`−${money(shown.reward_discount_minor)}`} />}
                  {shown.points_discount_minor > 0 && <Figure label="Points" value={`−${money(shown.points_discount_minor)}`} />}
                  <Figure label="Pay" value={money(shown.net_minor)} big />
                  <Figure label="Earns" value={`+${formatPoints(shown.earned_total)} pts`} />
                  <Figure label="Balance after" value={`${formatPoints(shown.points_after)} pts`} wide />
                </dl>
              )}
              {shown && shown.value_lost_minor > 0 && (
                <p className="text-xs text-warning">
                  The reward is worth {money(shown.value_lost_minor)} more than the bill; that part is lost.
                </p>
              )}
              {shown && shown.unlocks.length > 0 && (
                <p className="text-xs text-success">After this visit: unlocks {shown.unlocks.map((u) => u.name).join(", ")}.</p>
              )}
            </div>
            <button
              ref={confirmRef}
              type="button"
              className="btn min-h-12 w-full text-base sm:min-h-14 lg:w-56"
              disabled={!canConfirm}
              onClick={confirm}
            >
              {saving ? (
                <>
                  <Loader2 aria-hidden size={18} className="animate-spin motion-reduce:animate-none" /> Saving…
                </>
              ) : (
                <>Confirm{shown && !quoting ? ` · ${money(shown.net_minor)}` : ""}</>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function readBack(q: SaleQuote, money: (m: number) => string) {
  const used = [q.reward_name, q.points_redeemed > 0 ? `${formatPoints(q.points_redeemed)} pts off` : null].filter(Boolean);
  const head = used.length ? `${used.join(" + ")}: pay` : "No points used: pay";
  return `${head} ${money(q.net_minor)}, earn ${formatPoints(q.earned_total)} pts, balance after ${formatPoints(q.points_after)} pts.`;
}

// "wide" figures only show from tablet width up, so the bar stays short on phones
function Figure({ label, value, big, wide }: { label: string; value: string; big?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? "hidden flex-col sm:flex" : "flex flex-col"}>
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className={big ? "figure text-[28px] leading-tight text-ink" : "text-base font-semibold tabular-nums text-ink"}>
        {value}
      </dd>
    </div>
  );
}

function RewardCard({
  r,
  selected,
  best,
  askingLoss,
  money,
  onClick,
}: {
  r: RewardOption;
  selected: boolean;
  best: boolean;
  askingLoss: boolean;
  money: (m: number) => string;
  onClick: () => void;
}) {
  const usable = r.status === "available";
  const why =
    r.status === "locked"
      ? `Needs ${formatPoints(r.needs)} more`
      : r.status === "out_of_stock"
        ? "Out of stock"
        : r.status === "min_bill"
          ? `Bill of ${money(r.min_bill_minor ?? 0)} or more`
          : r.status === "bill_too_small"
            ? "Bill smaller than the reward"
            : null;
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={!usable && !selected}
      onClick={onClick}
      className={`flex min-h-28 flex-col items-start gap-1 rounded-[var(--radius-control)] border p-3 text-left text-sm transition-[background-color,transform] duration-100 active:translate-y-px disabled:cursor-not-allowed ${
        selected
          ? "border-accent bg-accent-soft shadow-[inset_0_0_0_1px_var(--color-accent)]"
          : usable
            ? "border-line-input bg-surface hover:bg-surface-muted"
            : "border-dashed border-line-input bg-surface text-muted"
      }`}
    >
      <span className="flex w-full items-start justify-between gap-2">
        <span className="font-semibold text-ink">{r.name}</span>
        {!usable && <Lock aria-hidden size={14} className="mt-0.5 shrink-0 text-subtle" />}
      </span>
      <span className="tabular-nums text-muted">
        {formatPoints(r.points_cost)} pts{r.discount_minor > 0 ? ` · ${money(r.discount_minor)} off` : ""}
      </span>
      {why && <span className="text-xs text-subtle">{why}</span>}
      {usable && r.unlocked_by_visit && <span className="text-xs font-medium text-success">Unlocked by this visit</span>}
      {usable && best && !selected && <span className="text-xs text-subtle">Best value</span>}
      {askingLoss && (
        <span className="text-xs font-medium text-warning">
          {money(r.value_lost_minor)} of its value is lost on this bill. Tap again to use it.
        </span>
      )}
      {selected && <span className="mt-auto text-xs font-semibold text-ink">Selected · tap to remove</span>}
    </button>
  );
}

function VoucherCard({
  v,
  selected,
  money,
  onClick,
}: {
  v: VoucherOption;
  selected: boolean;
  money: (m: number) => string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-h-28 flex-col items-start gap-1 rounded-[var(--radius-control)] border p-3 text-left text-sm transition-[background-color,transform] duration-100 active:translate-y-px ${
        selected
          ? "border-accent bg-accent-soft shadow-[inset_0_0_0_1px_var(--color-accent)]"
          : "border-line-input bg-surface hover:bg-surface-muted"
      }`}
    >
      <span className="flex items-center gap-1.5 font-semibold text-ink">
        <Ticket aria-hidden size={14} className="text-points-ink" /> {v.name}
      </span>
      <span className="text-muted">
        Voucher {v.code}
        {v.discount_minor > 0 ? ` · ${money(v.discount_minor)} off` : ""}
      </span>
      <span className="text-xs text-points-ink">Already paid for with points</span>
      {selected && <span className="mt-auto text-xs font-semibold text-ink">Selected · tap to remove</span>}
    </button>
  );
}

function LastSale({
  last,
  money,
  canVoid,
  voidState,
  voiding,
  onVoid,
}: {
  last: { sale: SaleResult; name: string };
  money: (m: number) => string;
  canVoid: boolean;
  voidState: string;
  voiding: boolean;
  onVoid: () => void;
}) {
  const s = last.sale;
  if (voidState === "done")
    return (
      <p role="status" className="rounded-[var(--radius-control)] bg-surface-muted p-3 text-sm text-ink">
        Bill {s.external_ref} for {last.name} was voided. Their points are back to what they were.
      </p>
    );
  const used = [s.reward_name, s.points_redeemed > 0 ? `${formatPoints(s.points_redeemed)} pts` : null].filter(Boolean);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] bg-accent-soft p-3 text-sm text-ink"
    >
      <CheckCircle2 aria-hidden size={20} className="shrink-0 text-success" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">
          {s.duplicate ? "Already saved" : "Saved"} {s.external_ref}.
        </span>{" "}
        {last.name} paid {money(s.net_minor)}
        {used.length > 0 && `, used ${used.join(" + ")}`}, earned {formatPoints(s.earned_total)} pts. Balance now{" "}
        <span className="font-semibold tabular-nums">{formatPoints(s.points_after)} pts</span>.
        {s.unlocks && s.unlocks.length > 0 && (
          <span className="font-medium text-success"> Unlocked: {s.unlocks.map((u) => u.name).join(", ")}.</span>
        )}
        {voidState !== "idle" && voidState !== "asking" && <span className="block text-danger">{voidState}</span>}
      </p>
      {canVoid && (
        <button type="button" className="btn-quiet min-h-9 text-xs" disabled={voiding} onClick={onVoid}>
          {voiding ? "Voiding…" : voidState === "asking" ? "Tap again to void" : "Void bill"}
        </button>
      )}
    </div>
  );
}
