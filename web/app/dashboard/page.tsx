import Link from "next/link";
import { Calculator, ReceiptText, Users } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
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
  membership: { shop_name: string | null; customer: { name: string | null } | null } | null;
};

type Kpis = {
  customers: number;
  new_customers: number;
  points_outstanding: number;
  orders: number;
  voided: number;
  net_minor: number;
  discount_minor: number;
  daily: { day: string; net_minor: number }[];
};

export const metadata = { title: "Overview" };

export default async function Overview() {
  const { supabase, merchant, role } = await requireStaffMerchant();
  // the plain staff role looks up and enrols customers; totals aren't for them
  if (!can(role, "reports")) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Overview" description={`Welcome to ${merchant.name}.`} />
        <div className="panel">
          <EmptyState
            icon={Users}
            title="Look up or add a customer"
            action={
              <Link href="/dashboard/customers" className="btn">
                Go to Customers
              </Link>
            }
          >
            Your role can find customers, check their points and sign up new ones.
          </EmptyState>
        </div>
      </div>
    );
  }
  // totals are worked out in the database: lists stop at 1,000 rows
  const [kpiRes, orders] = await Promise.all([
    supabase.rpc("merchant_kpis", { p_merchant: merchant.id, p_days: DAYS }),
    supabase
      .from("orders")
      .select(
        "id, external_ref, ordered_at, amount_minor, discount_minor, net_minor, voided_at, membership:memberships(shop_name, customer:customers(name))",
      )
      .eq("merchant_id", merchant.id)
      .order("ordered_at", { ascending: false })
      .limit(6),
  ]);
  if (kpiRes.error) throw kpiRes.error;
  if (orders.error) throw orders.error;
  const kpi = kpiRes.data as Kpis;

  const recent = (orders.data ?? []) as unknown as OrderRow[];
  const money = (m: number) => formatMoney(m, merchant.currency);
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + (f(r) ?? 0), 0);

  // net sales per day for the last two weeks, in the shop's own time zone
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
  const dayLong = fmt({ weekday: "short", day: "numeric", month: "short" });
  const dayShort = fmt({ day: "numeric" });
  const bars: Bar[] = kpi.daily.map(({ day, net_minor }) => {
    const d = new Date(`${day}T00:00:00Z`); // a calendar date, so format it in UTC
    return { key: day, label: dayLong.format(d), short: dayShort.format(d), value: net_minor, display: money(net_minor) };
  });
  const fortnight = sum(bars, (b) => b.value);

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
        <Stat label="Customers" value={formatPoints(kpi.customers)} note={`${kpi.new_customers} joined in ${DAYS} days`} />
        <Stat
          label="Orders"
          value={formatPoints(kpi.orders)}
          note={kpi.voided > 0 ? `${kpi.voided} voided, not counted` : undefined}
        />
        <Stat label="Net revenue" value={money(kpi.net_minor)} />
        <Stat label="Paid with points" value={money(kpi.discount_minor)} note="Discounts at the till" />
        <Stat
          label="Points outstanding"
          value={formatPoints(kpi.points_outstanding)}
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
                    <p className="truncate text-sm font-medium">{o.membership?.shop_name || o.membership?.customer?.name || "Walk-in customer"}</p>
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
