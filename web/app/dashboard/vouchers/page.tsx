import Link from "next/link";
import { Ticket } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { formatPoints } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionButton } from "@/components/ui/confirm-action";
import CodeForm from "./code-form";
import { cancelVoucher, markUsed } from "./actions";

export const metadata = { title: "Vouchers" };

type Row = {
  id: string;
  claim_code: string;
  status: string;
  points: number;
  created_at: string;
  reward: { name: string } | null;
  membership: { id: string; shop_name: string | null; customer: { name: string | null; email: string | null } | null } | null;
};

const STATUS: Record<string, { label: string; badge: string }> = {
  available: { label: "Ready to use", badge: "badge-points" },
  pending: { label: "Ready to use", badge: "badge-points" },
  fulfilled: { label: "Used", badge: "badge-neutral" },
  cancelled: { label: "Cancelled, points returned", badge: "badge-neutral" },
  expired: { label: "Expired", badge: "badge-warning" },
};

const FILTERS = { open: "Ready to use", all: "All" } as const;

export default async function VouchersPage({ searchParams }: PageProps<"/dashboard/vouchers">) {
  const { supabase, merchant } = await requireStaffMerchant();
  const sp = await searchParams;
  const show: keyof typeof FILTERS = sp.show === "all" ? "all" : "open";
  const { data, error } = await supabase
    .from("redemptions")
    .select(
      "id, claim_code, status, points, created_at, reward:rewards(name), membership:memberships(id, shop_name, customer:customers(name, email))",
    )
    .eq("merchant_id", merchant.id)
    .not("reward_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const all = (data ?? []) as unknown as Row[];
  const isOpen = (r: Row) => r.status === "available" || r.status === "pending";
  const open = all.filter(isOpen).length;
  const rows = show === "open" ? all.filter(isOpen) : all;
  const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: merchant.timezone });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Vouchers"
        description="When a customer claims a reward they get a code. Type it here when they show it, then hand over the reward."
      />

      <section className="panel panel-pad stub-top !rounded-t-none border-t-0 pt-6" aria-labelledby="code-h">
        <h2 id="code-h" className="panel-title mb-3">
          Use a voucher
        </h2>
        <CodeForm />
      </section>

      <section className="panel overflow-hidden" aria-labelledby="list-h">
        <div className="panel-head">
          <h2 id="list-h" className="panel-title">
            {open} {open === 1 ? "voucher" : "vouchers"} waiting to be used
          </h2>
          <nav aria-label="Filter vouchers" className="flex rounded-[var(--radius-control)] border border-line-input p-0.5">
            {Object.entries(FILTERS).map(([k, label]) => (
              <Link
                key={k}
                href={k === "open" ? "/dashboard/vouchers" : "/dashboard/vouchers?show=all"}
                aria-current={show === k ? "page" : undefined}
                className={`rounded-[4px] px-3 py-1.5 text-sm ${show === k ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={Ticket} title={show === "open" && all.length > 0 ? "No vouchers waiting" : "No vouchers yet"}>
            {show === "open" && all.length > 0
              ? "Every claimed voucher has been used or cancelled."
              : "They appear here once customers claim rewards with their points."}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Reward</th>
                  <th scope="col">Customer</th>
                  <th scope="col" className="num">
                    Points
                  </th>
                  <th scope="col">Claimed</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const c = r.membership?.customer;
                  const live = isOpen(r);
                  const st = STATUS[r.status] ?? { label: r.status, badge: "badge-neutral" };
                  const reward = r.reward?.name ?? "Removed reward";
                  return (
                    <tr key={r.id} className={live ? "" : "text-subtle"}>
                      <td className="cell-lead font-mono font-semibold tracking-widest">{r.claim_code}</td>
                      <td data-label="Reward">{reward}</td>
                      <td data-label="Customer">
                        {r.membership ? (
                          <Link href={`/dashboard/customers/${r.membership.id}`} className="hover:text-accent hover:underline">
                            {r.membership?.shop_name || c?.name || c?.email || "Member"}
                          </Link>
                        ) : (
                          "Member"
                        )}
                      </td>
                      <td data-label="Points" className="num">
                        {formatPoints(r.points)}
                      </td>
                      <td data-label="Claimed" className="whitespace-nowrap">
                        {fmt.format(new Date(r.created_at))}
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                      </td>
                      <td className="cell-actions">
                        {live && (
                          <div className="flex flex-wrap gap-2 md:justify-end">
                            <ActionButton
                              action={markUsed}
                              fields={{ code: r.claim_code }}
                              label="Mark used"
                              pendingLabel="Saving…"
                              success={`Voucher ${r.claim_code} marked used.`}
                              confirm={{
                                title: "Mark this voucher used?",
                                body: `Only do this when you hand over the ${reward}. The code can't be used again.`,
                                confirmLabel: "Mark used",
                              }}
                            />
                            <ActionButton
                              action={cancelVoucher}
                              fields={{ id: r.id }}
                              label="Cancel"
                              pendingLabel="Cancelling…"
                              success={`Voucher ${r.claim_code} cancelled. ${formatPoints(r.points)} points went back to the customer.`}
                              confirm={{
                                title: "Cancel this voucher?",
                                body: `The code ${r.claim_code} stops working and ${formatPoints(r.points)} points go back to the customer.`,
                                confirmLabel: "Cancel voucher",
                                danger: true,
                              }}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
