import Link from "next/link";
import { Download, ReceiptText, SearchX } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { listMembers, memberLabel } from "@/lib/members";
import { formatMoney, formatPoints } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Stat, StatGroup } from "@/components/ui/stat";

export const metadata = { title: "Orders" };

type OrderRow = {
  id: string;
  external_ref: string | null;
  voided_at: string | null;
  ordered_at: string;
  amount_minor: number;
  points_redeemed: number;
  discount_minor: number;
  net_minor: number;
  membership_id: string | null;
};

const LIMIT = 500;

export default async function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  const { supabase, merchant } = await requireStaffMerchant();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const member = str("member");
  const q = str("q");
  const from = str("from");
  const to = str("to");
  const filtered = Boolean(member || q || from || to);

  let query = supabase
    .from("orders")
    .select("id, external_ref, ordered_at, amount_minor, points_redeemed, discount_minor, net_minor, membership_id, voided_at")
    .eq("merchant_id", merchant.id)
    .order("ordered_at", { ascending: false })
    .limit(LIMIT);
  if (member) query = query.eq("membership_id", member);
  if (q) query = query.ilike("external_ref", `%${q.replace(/[%_]/g, "")}%`);
  if (from) query = query.gte("ordered_at", new Date(`${from}T00:00:00`).toISOString());
  if (to) query = query.lt("ordered_at", new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString());
  // on Free, the last 30 days only (history_since is null on paid plans)
  const { data: since, error: sinceError } = await supabase.rpc("history_since", { p_merchant: merchant.id });
  if (sinceError) throw sinceError;
  if (since) query = query.gte("ordered_at", since as string);

  const [{ data: orders, error }, members] = await Promise.all([query, listMembers(supabase, merchant.id)]);
  if (error) throw error;
  const rows = (orders ?? []) as OrderRow[];
  const orderIds = rows.map((o) => o.id);
  const { data: earned } = orderIds.length
    ? await supabase.from("points_ledger").select("order_id, delta").in("order_id", orderIds).eq("kind", "earn_order")
    : { data: [] as { order_id: string; delta: number }[] };
  const earnedBy = new Map<string, number>();
  for (const e of earned ?? []) earnedBy.set(e.order_id!, (earnedBy.get(e.order_id!) ?? 0) + e.delta);
  const nameBy = new Map(members.map((m) => [m.id, m.customer?.name || memberLabel(m)]));
  const money = (m: number) => formatMoney(m, merchant.currency);
  const live = rows.filter((o) => !o.voided_at);
  const total = (f: (o: OrderRow) => number) => live.reduce((a, o) => a + f(o), 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Orders"
        description="Every bill recorded at the till or imported, newest first."
        actions={
          /* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */
          <a className="btn-quiet" href="/dashboard/data/export/orders">
            <Download aria-hidden size={16} /> Export CSV
          </a>
        }
      />
      {since ? (
        <p className="notice notice-info">
          <span>
            The Free plan shows the last 30 days of orders. Your full backup on the Data page has everything.{" "}
            <Link href="/dashboard/billing" className="font-medium underline">
              See plans
            </Link>
          </span>
        </p>
      ) : null}

      <form
        className="panel panel-pad grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto]"
        aria-label="Filter orders"
      >
        <div>
          <label className="label" htmlFor="q">
            Bill no. or note
          </label>
          <input id="q" name="q" type="search" defaultValue={q} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="member">
            Customer
          </label>
          <select id="member" name="member" defaultValue={member} className="input">
            <option value="">All customers</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {memberLabel(m)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">
            From
          </label>
          <input id="from" name="from" type="date" defaultValue={from} max={to || undefined} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="to">
            To
          </label>
          <input id="to" name="to" type="date" defaultValue={to} min={from || undefined} className="input" />
        </div>
        <div className="flex items-end gap-2">
          <button className="btn flex-1 sm:flex-none">Filter</button>
          {filtered && (
            <Link href="/dashboard/orders" className="btn-ghost">
              Clear
            </Link>
          )}
        </div>
      </form>

      {rows.length > 0 && (
        <StatGroup cols={4}>
          <Stat
            label={filtered ? "Matching orders" : "Orders"}
            value={formatPoints(live.length)}
            note={rows.length === LIMIT ? `Showing the latest ${LIMIT}` : undefined}
          />
          <Stat label="Bills" value={money(total((o) => o.amount_minor))} />
          <Stat label="Paid with points" value={money(total((o) => o.discount_minor))} />
          <Stat label="Net paid" value={money(total((o) => o.net_minor))} />
        </StatGroup>
      )}

      <section className="panel overflow-hidden" aria-label="Orders">
        {rows.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={SearchX}
              title="No orders match these filters"
              action={
                <Link href="/dashboard/orders" className="btn-quiet">
                  Clear filters
                </Link>
              }
            >
              Try a wider date range or a different customer.
            </EmptyState>
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="No orders yet"
              action={
                <Link href="/dashboard/till" className="btn">
                  Record an order
                </Link>
              }
            >
              Bills you record at the till, or import from a spreadsheet, show here.
            </EmptyState>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Bill no.</th>
                  <th scope="col" className="num">
                    Bill
                  </th>
                  <th scope="col" className="num">
                    Points discount
                  </th>
                  <th scope="col" className="num">
                    Paid
                  </th>
                  <th scope="col" className="num">
                    Points earned / used
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className={o.voided_at ? "text-subtle" : "hover:bg-surface-muted/60"}>
                    <td className="cell-lead whitespace-nowrap">
                      {new Date(o.ordered_at).toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: merchant.timezone,
                      })}
                      {o.voided_at && <span className="badge badge-danger ml-2">Voided</span>}
                    </td>
                    <td data-label="Customer">
                      {o.membership_id ? (
                        <Link href={`/dashboard/customers/${o.membership_id}`} className="hover:text-accent hover:underline">
                          {nameBy.get(o.membership_id) ?? "Customer"}
                        </Link>
                      ) : (
                        "Walk-in"
                      )}
                    </td>
                    <td data-label="Bill no." className="text-muted">
                      {o.external_ref}
                    </td>
                    <td data-label="Bill" className="num">
                      {money(o.amount_minor)}
                    </td>
                    <td data-label="Points discount" className="num">
                      {o.discount_minor ? `−${money(o.discount_minor)}` : "—"}
                    </td>
                    <td data-label="Paid" className={`num font-semibold ${o.voided_at ? "line-through" : ""}`}>
                      {money(o.net_minor)}
                    </td>
                    <td data-label="Points earned / used" className="num whitespace-nowrap">
                      <span className="text-success">+{formatPoints(earnedBy.get(o.id) ?? 0)}</span>
                      <span className="text-subtle"> / </span>
                      <span className="text-danger">−{formatPoints(o.points_redeemed)}</span>
                    </td>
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
