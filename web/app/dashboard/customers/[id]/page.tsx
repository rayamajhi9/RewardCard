import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, Gift, History, ReceiptText, Ticket } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { formatMoney, formatPoints } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { Stat, StatGroup } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionButton } from "@/components/ui/confirm-action";
import { Progress } from "@/components/ui/progress";
import PrintButton from "./print-button";
import GiveReward from "./give-reward";
import { RenameMember } from "./rename-member";
import { markUsed } from "../../vouchers/actions";

const KIND: Record<string, string> = {
  earn_order: "Earned on order",
  earn_checkin: "Earned on check-in",
  earn_signup: "Welcome bonus",
  redeem: "Redeemed",
  adjust: "Adjustment",
  reversal: "Reversal",
  expire: "Expired",
};

export default async function StatementPage({ params }: PageProps<"/dashboard/customers/[id]">) {
  const { id } = await params;
  const { supabase, merchant } = await requireStaffMerchant();
  const { data: m } = await supabase
    .from("memberships")
    .select("id, shop_name, points_balance, lifetime_spend_minor, visit_count, created_at, customer:customers(name, email, phone)")
    .eq("id", id)
    .eq("merchant_id", merchant.id)
    .maybeSingle();
  if (!m) notFound();
  const [{ data: orders }, { data: ledger }, { data: rewards }, { data: vouchers }] = await Promise.all([
    supabase
      .from("orders")
      .select("id, external_ref, ordered_at, amount_minor, points_redeemed, discount_minor, net_minor, redeem_rate, voided_at")
      .eq("membership_id", id)
      .order("ordered_at"),
    supabase
      .from("points_ledger")
      .select("id, kind, delta, order_id, created_at, note")
      .eq("membership_id", id)
      .order("created_at"),
    supabase
      .from("rewards")
      .select("id, name, points_cost, stock")
      .eq("merchant_id", merchant.id)
      .eq("active", true)
      .order("points_cost"),
    supabase
      .from("redemptions")
      .select("id, claim_code, reward:rewards(name)")
      .eq("membership_id", id)
      .eq("status", "available")
      .not("reward_id", "is", null)
      .order("created_at", { ascending: false }),
  ]);
  const ready = (vouchers ?? []) as unknown as { id: string; claim_code: string; reward: { name: string } | null }[];
  const c = m.customer as unknown as { name: string | null; email: string | null; phone: string | null };
  const name = m.shop_name || c?.name || "Unnamed";
  const money = (x: number) => formatMoney(x, merchant.currency);
  const earned = (ledger ?? []).filter((l) => l.delta > 0).reduce((a, l) => a + l.delta, 0);
  const spent = (ledger ?? []).filter((l) => l.delta < 0).reduce((a, l) => a - l.delta, 0);
  const refById = new Map((orders ?? []).map((o) => [o.id, o.external_ref]));
  const dateById = new Map((orders ?? []).map((o) => [o.id, o.ordered_at as string]));
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: merchant.timezone });
  const since = new Date(m.created_at).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: merchant.timezone });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: "Customers", href: "/dashboard/customers" }, { label: name }]}
        title={name}
        description={
          <>
            {c?.email ?? c?.phone}
            <span className="text-subtle"> · member since {since}</span>
            <span className="hidden print:inline"> · {merchant.name} loyalty statement</span>
          </>
        }
        actions={
          <>
            <RenameMember membership={m.id} name={m.shop_name} />
            <PrintButton />
            <Link href={`/dashboard/till?member=${m.id}`} className="btn">
              <Calculator aria-hidden size={16} /> Record an order
            </Link>
          </>
        }
      />

      <StatGroup cols={5}>
        <Stat label="Balance" value={formatPoints(m.points_balance)} tone="points" note="Points available" />
        <Stat label="Points earned" value={formatPoints(earned)} />
        <Stat label="Points used" value={formatPoints(spent)} />
        <Stat label="Total paid" value={money(m.lifetime_spend_minor)} />
        <Stat label="Visits" value={formatPoints(m.visit_count)} />
      </StatGroup>

      <section className="no-print panel" aria-labelledby="rewards-h">
        <div className="panel-head">
          <div>
            <h2 id="rewards-h" className="panel-title">
              Rewards
            </h2>
            <p className="text-sm text-muted">
              Claiming takes the points now and makes a voucher, the same as if they claimed it on their phone.
            </p>
          </div>
        </div>
        {ready.length > 0 && (
          <ul className="flex flex-col gap-2 border-b border-line p-4 sm:px-5">
            {ready.map((v) => (
              <li
                key={v.id}
                className="stub-notch flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-dashed border-points-ink/40 bg-points-soft px-4 py-2.5 [--stub-bg:var(--color-surface)]"
              >
                <span className="flex items-center gap-2 text-sm">
                  <Ticket aria-hidden size={16} className="text-points-ink" />
                  <span className="font-medium">{v.reward?.name ?? "Reward"}</span>
                  <span className="font-mono font-semibold tracking-widest text-points-ink">{v.claim_code}</span>
                </span>
                <ActionButton
                  action={markUsed}
                  fields={{ code: v.claim_code }}
                  label="Mark used"
                  pendingLabel="Saving…"
                  success={`Voucher ${v.claim_code} marked used. Hand over the ${v.reward?.name ?? "reward"}.`}
                  confirm={{
                    title: "Mark this voucher used?",
                    body: `Only do this when you hand over the ${v.reward?.name ?? "reward"}. The voucher can't be used again.`,
                    confirmLabel: "Mark used",
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {(rewards ?? []).length === 0 ? (
          <EmptyState compact icon={Gift} title="No rewards to claim">
            Add one on the{" "}
            <Link href="/dashboard/rewards" className="font-medium text-accent underline">
              Rewards
            </Link>{" "}
            page.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {(rewards ?? []).map((r) => {
              const short = r.points_cost - m.points_balance;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{r.name}</p>
                    <p className="text-xs text-subtle">{formatPoints(r.points_cost)} pts</p>
                  </div>
                  {r.stock === 0 ? (
                    <span className="badge badge-neutral">Out of stock</span>
                  ) : short > 0 ? (
                    <div className="flex w-44 flex-col items-end gap-1">
                      <span className="text-xs text-muted">Needs {formatPoints(short)} more</span>
                      <Progress value={(m.points_balance * 100) / r.points_cost} label={`Progress to ${r.name}`} />
                    </div>
                  ) : (
                    <GiveReward membership={m.id} reward={r.id} name={r.name} cost={formatPoints(r.points_cost)} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel overflow-hidden" aria-labelledby="orders-h">
        <div className="panel-head">
          <h2 id="orders-h" className="panel-title">
            Orders <span className="font-normal text-subtle">({orders?.length ?? 0})</span>
          </h2>
        </div>
        {(orders ?? []).length === 0 ? (
          <EmptyState compact icon={ReceiptText} title="No orders yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Bill no.</th>
                  <th scope="col" className="num">
                    Bill
                  </th>
                  <th scope="col" className="num">
                    Points used
                  </th>
                  <th scope="col" className="num">
                    Discount
                  </th>
                  <th scope="col" className="num">
                    Paid
                  </th>
                </tr>
              </thead>
              <tbody>
                {(orders ?? []).map((o) => (
                  <tr key={o.id} className={o.voided_at ? "text-subtle line-through decoration-subtle/50" : ""}>
                    <td className="cell-lead whitespace-nowrap">
                      {when(o.ordered_at)}
                      {o.voided_at && <span className="badge badge-danger ml-2 no-underline">Voided</span>}
                    </td>
                    <td data-label="Bill no.">{o.external_ref}</td>
                    <td data-label="Bill" className="num">
                      {money(o.amount_minor)}
                    </td>
                    <td data-label="Points used" className="num">
                      {formatPoints(o.points_redeemed)}
                    </td>
                    <td data-label="Discount" className="num">
                      {money(o.discount_minor)}
                    </td>
                    <td data-label="Paid" className="num font-medium">
                      {money(o.net_minor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel overflow-hidden" aria-labelledby="ledger-h">
        <div className="panel-head">
          <h2 id="ledger-h" className="panel-title">
            Points history
          </h2>
        </div>
        {(ledger ?? []).length === 0 ? (
          <EmptyState compact icon={History} title="No points movements yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">What</th>
                  <th scope="col">Bill no.</th>
                  <th scope="col" className="num">
                    Points
                  </th>
                </tr>
              </thead>
              <tbody>
                {(ledger ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="cell-lead whitespace-nowrap">
                      {when((l.order_id && dateById.get(l.order_id)) || l.created_at)}
                    </td>
                    <td data-label="What">
                      {KIND[l.kind] ?? l.kind}
                      {l.note ? <span className="text-subtle"> · {l.note}</span> : ""}
                    </td>
                    <td data-label="Bill no.">{l.order_id ? refById.get(l.order_id) : ""}</td>
                    <td data-label="Points" className={`num font-semibold ${l.delta > 0 ? "text-success" : "text-danger"}`}>
                      {l.delta > 0 ? "+" : "−"}
                      {formatPoints(Math.abs(l.delta))}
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
