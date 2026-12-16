import Link from "next/link";
import { Search, Users } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { listRules, searchMembers } from "@/lib/members";
import { nextMilestone, unlockedRate, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Points } from "@/components/ui/points";
import AddCustomerForm from "./add-form";

export const metadata = { title: "Customers" };

const PAGE_SIZE = 50;

const SORTS = {
  recent: "Newest first",
  points: "Most points",
  spend: "Most spent",
  visits: "Most visits",
} as const;
type Sort = keyof typeof SORTS;

export default async function CustomersPage({ searchParams }: PageProps<"/dashboard/customers">) {
  const { supabase, merchant } = await requireStaffMerchant();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const sort: Sort = typeof sp.sort === "string" && sp.sort in SORTS ? (sp.sort as Sort) : "recent";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  // search, sort and paging run in the database, so shops past 1,000 members see everyone
  const [{ rows: members, total }, rules] = await Promise.all([
    searchMembers(supabase, merchant.id, { q, sort, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    listRules(supabase, merchant.id),
  ]);
  const money = (m: number) => formatMoney(m, merchant.currency);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (n: number) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (sort !== "recent") p.set("sort", sort);
    if (n > 1) p.set("page", String(n));
    const qs = p.toString();
    return `/dashboard/customers${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Customers"
        description="Everyone in your program, their points and how close they are to a better rate."
      />
      <AddCustomerForm />

      <section className="panel" aria-labelledby="list-h">
        <div className="panel-head">
          <h2 id="list-h" className="panel-title">
            {q
              ? `${formatPoints(total)} ${total === 1 ? "match" : "matches"}`
              : `${formatPoints(total)} ${total === 1 ? "customer" : "customers"}`}
          </h2>
          <form role="search" className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search aria-hidden size={16} className="pointer-events-none absolute top-3 left-3 text-subtle" />
              <label htmlFor="cust-q" className="sr-only">
                Search customers
              </label>
              <input
                id="cust-q"
                name="q"
                type="search"
                defaultValue={q}
                placeholder="Name, email or phone"
                className="input pl-9"
              />
            </div>
            <label htmlFor="cust-sort" className="sr-only">
              Sort by
            </label>
            <select id="cust-sort" name="sort" defaultValue={sort} className="input w-auto">
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button className="btn-quiet">Apply</button>
            {(q || sort !== "recent") && (
              <Link href="/dashboard/customers" className="btn-ghost">
                Clear
              </Link>
            )}
          </form>
        </div>

        {members.length === 0 ? (
          q ? (
            <EmptyState compact icon={Search} title={`No customer matches “${q}”`}>
              Check the spelling, or search by the last digits of their phone number.
            </EmptyState>
          ) : (
            <EmptyState icon={Users} title="No customers yet">
              Add your first customer above, or share your customer page so people can join on their phone.
            </EmptyState>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col" className="num">
                    Points
                  </th>
                  <th scope="col" className="num">
                    Total paid
                  </th>
                  <th scope="col" className="num">
                    Visits
                  </th>
                  <th scope="col">Redeem rate</th>
                  <th scope="col">Next milestone</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const ms = nextMilestone(rules as Rule[], m.lifetime_spend_minor, m.visit_count, money);
                  return (
                    <tr key={m.id} className="hover:bg-surface-muted/60">
                      <td className="cell-lead">
                        <Link
                          href={`/dashboard/customers/${m.id}`}
                          className="font-medium text-ink hover:text-accent hover:underline"
                        >
                          {m.customer?.name || "Unnamed"}
                        </Link>
                        <div className="text-xs text-subtle">{m.customer?.email ?? m.customer?.phone}</div>
                      </td>
                      <td data-label="Points" className="num font-semibold">
                        <Points value={formatPoints(m.points_balance)} />
                      </td>
                      <td data-label="Total paid" className="num">
                        {money(m.lifetime_spend_minor)}
                      </td>
                      <td data-label="Visits" className="num">
                        {m.visit_count}
                      </td>
                      <td data-label="Redeem rate" className="whitespace-nowrap text-muted">
                        {unlockedRate(rules as Rule[], m.lifetime_spend_minor, m.visit_count)} pts = {money(100)}
                      </td>
                      <td data-label="Next milestone" className="text-xs text-muted">
                        {ms ? (
                          <div className="flex w-full max-w-48 flex-col gap-1 max-md:items-end">
                            <span>{ms.label}</span>
                            <Progress
                              value={ms.pct}
                              label={`Progress to the next milestone for ${m.customer?.name || "this customer"}`}
                            />
                          </div>
                        ) : (
                          <span className="badge badge-success">Best rate unlocked</span>
                        )}
                      </td>
                      <td className="cell-actions whitespace-nowrap text-right">
                        <div className="flex gap-2 md:justify-end">
                          <Link className="btn-quiet btn-sm" href={`/dashboard/till?member=${m.id}`}>
                            Order
                          </Link>
                          <Link className="btn-quiet btn-sm" href={`/dashboard/customers/${m.id}`}>
                            Statement
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm sm:px-5">
            <span className="text-subtle">
              Page {page} of {pages}
            </span>
            <span className="flex gap-2">
              {page > 1 && (
                <Link className="btn-quiet btn-sm" href={pageHref(page - 1)}>
                  Previous
                </Link>
              )}
              {page < pages && (
                <Link className="btn-quiet btn-sm" href={pageHref(page + 1)}>
                  Next
                </Link>
              )}
            </span>
          </nav>
        )}
      </section>
    </div>
  );
}
