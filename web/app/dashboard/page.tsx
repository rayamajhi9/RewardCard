import Link from "next/link";
import { Calculator, ReceiptText, Users } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { formatMoney, formatPoints } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { Stat, StatGroup } from "@/components/ui/stat";
import { BarChart, type Bar } from "@/components/ui/bar-chart";
import { EmptyState } from "@/components/ui/empty-state";
import { CopyButton } from "@/components/ui/copy-button";

const DAYS = 14;

type OrderRow = {
  id: string;
  external_ref: string | null;
  ordered_at: string;
  amount_minor: number;
  discount_minor: number;
  net_minor: number;
  voided_at: string | null;
  membership: { customer: { name: string | null } | null } | null;
};

export const metadata = { title: "Overview" };

// read the clock outside render-time purity checks
function nowMs() {
  return Date.now();
}

export default async function Overview() {
  const { supabase, merchant } = await requireStaffMerchant();
  const [members, orders] = await Promise.all([
    supabase.from("memberships").select("points_balance, created_at").eq("merchant_id", merchant.id),
    supabase
      .from("orders")
      .select(
        "id, external_ref, ordered_at, amount_minor, discount_minor, net_minor, voided_at, membership:memberships(customer:customers(name))",
      )
      .eq("merchant_id", merchant.id)
      .order("ordered_at", { ascending: false }),
  ]);
  if (members.error) throw members.error;
  if (orders.error) throw orders.error;

  const all = (orders.data ?? []) as unknown as OrderRow[];
  // voided bills were undone at the till; they don't count as sales
  const live = all.filter((o) => !o.voided_at);
  const money = (m: number) => formatMoney(m, merchant.currency);
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + (f(r) ?? 0), 0);

  // net sales per day for the last two weeks, in the shop's own time zone
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: merchant.timezone });
  const dayLong = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: merchant.timezone,
  });
  const dayShort = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: merchant.timezone });
  const byDay = new Map<string, number>();
  for (const o of live) {
    const k = dayKey.format(new Date(o.ordered_at));
    byDay.set(k, (byDay.get(k) ?? 0) + o.net_minor);
  }
  const now = nowMs();
  const bars: Bar[] = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(now - (DAYS - 1 - i) * 86400000);
    const k = dayKey.format(d);
    const v = byDay.get(k) ?? 0;
    return { key: k, label: dayLong.format(d), short: dayShort.format(d), value: v, display: money(v) };
  });
  const fortnight = sum(bars, (b) => b.value);
  const recent = all.slice(0, 6);
  const newMembers = (members.data ?? []).filter((m) => now - new Date(m.created_at).getTime() < DAYS * 86400000).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        description={`How ${merchant.name}'s loyalty program is doing.`}
        actions={
          <Link href="/dashboard/till" className="btn lg:hidden">
            <Calculator aria-hidden size={16} /> Record an order
          </Link>
        }
      />

      <StatGroup cols={5}>
        <Stat label="Customers" value={formatPoints(members.data.length)} note={`${newMembers} joined in ${DAYS} days`} />
        <Stat
          label="Orders"
          value={formatPoints(live.length)}
          note={all.length > live.length ? `${all.length - live.length} voided, not counted` : undefined}
        />
        <Stat label="Net revenue" value={money(sum(live, (o) => o.net_minor))} />
        <Stat label="Paid with points" value={money(sum(live, (o) => o.discount_minor))} note="Discounts at the till" />
        <Stat
          label="Points outstanding"
          value={formatPoints(sum(members.data, (m) => m.points_balance))}
          tone="points"
          note="Owed to customers"
        />
      </StatGroup>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="panel" aria-labelledby="sales-h">
          <div className="panel-head">
            <h2 id="sales-h" className="panel-title">
              Net sales, last {DAYS} days
            </h2>
            <p className="figure text-lg text-ink">{money(fortnight)}</p>
          </div>
          <BarChart
            bars={bars}
            caption={`Net sales per day for the last ${DAYS} days`}
            emptyText={`No sales in the last ${DAYS} days.`}
          />
        </section>

        <section className="panel flex flex-col" aria-labelledby="recent-h">
          <div className="panel-head">
            <h2 id="recent-h" className="panel-title">
              Latest orders
            </h2>
            <Link href="/dashboard/orders" className="text-sm font-medium text-accent hover:underline">
              All orders
            </Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              compact
              icon={ReceiptText}
              title="No orders yet"
              action={
                <Link href="/dashboard/till" className="btn">
                  Record the first order
                </Link>
              }
            >
              Orders you record at the till show here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{o.membership?.customer?.name || "Walk-in customer"}</p>
                    <p className="truncate text-xs text-subtle">
                      {new Date(o.ordered_at).toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: merchant.timezone,
                      })}
                      {o.external_ref ? ` · ${o.external_ref}` : ""}
                    </p>
                  </div>
                  {o.voided_at ? (
                    <span className="badge badge-danger">Voided</span>
                  ) : (
                    <span className="text-sm font-semibold tabular-nums">{money(o.net_minor)}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section
        className="panel panel-pad flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        aria-labelledby="share-h"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-points-soft text-points-ink">
            <Users aria-hidden size={18} />
          </span>
          <div>
            <h2 id="share-h" className="text-sm font-semibold">
              Your customer page
            </h2>
            <p className="text-sm text-muted">
              Customers sign up and check their points at{" "}
              <Link
                className="font-medium text-accent underline-offset-2 hover:underline"
                href={`/m/${merchant.slug}`}
                target="_blank"
              >
                /m/{merchant.slug}
              </Link>
              . Print it as a QR code for the counter.
            </p>
          </div>
        </div>
        <CopyButton text={`/m/${merchant.slug}`} />
      </section>
    </div>
  );
}
