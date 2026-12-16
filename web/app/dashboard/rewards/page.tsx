import { Eye, EyeOff, Gift } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { formatMoney, formatPoints } from "@/lib/money";
import { rewardSummary, type Reward } from "@/lib/rewards";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionButton } from "@/components/ui/confirm-action";
import { Points } from "@/components/ui/points";
import RewardDialog from "./reward-form";
import { toggleReward } from "./actions";

export const metadata = { title: "Rewards" };

export default async function RewardsPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const { data, error } = await supabase
    .from("rewards")
    .select("id, name, description, kind, value, points_cost, stock, min_bill_minor, active")
    .eq("merchant_id", merchant.id)
    .order("points_cost");
  if (error) throw error;
  const rewards = (data ?? []) as Reward[];
  const showing = rewards.filter((r) => r.active).length;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: "Program" }, { label: "Rewards" }]}
        title="Rewards"
        description="Things customers claim with their points. A claim takes the points and gives them a voucher code to show at the counter. Spending points as a bill discount at the till is separate."
        actions={rewards.length > 0 && <RewardDialog currency={merchant.currency} variant="add" />}
      />
      <section className="panel overflow-hidden" aria-labelledby="list-h">
        {rewards.length > 0 && (
          <div className="panel-head">
            <h2 id="list-h" className="panel-title">
              {showing} of {rewards.length} showing to customers
            </h2>
          </div>
        )}
        {rewards.length === 0 ? (
          <EmptyState icon={Gift} title="No rewards yet" action={<RewardDialog currency={merchant.currency} variant="empty" />}>
            Something small and easy to give works well to start, like a free coffee for 775 points.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Reward</th>
                  <th scope="col" className="num">
                    Points
                  </th>
                  <th scope="col" className="num">
                    Stock
                  </th>
                  <th scope="col">Minimum bill</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rewards.map((r) => (
                  <tr key={r.id} className={r.active ? "" : "text-subtle"}>
                    <td className="cell-lead">
                      <div className="font-medium text-ink">{r.name}</div>
                      <div className="text-xs text-subtle">
                        {rewardSummary(r, merchant.currency)}
                        {r.description ? ` · ${r.description}` : ""}
                      </div>
                    </td>
                    <td data-label="Points" className="num font-semibold">
                      <Points value={formatPoints(r.points_cost)} />
                    </td>
                    <td data-label="Stock" className="num">
                      {r.stock === null ? (
                        "Unlimited"
                      ) : r.stock === 0 ? (
                        <span className="badge badge-warning">Out of stock</span>
                      ) : (
                        r.stock
                      )}
                    </td>
                    <td data-label="Minimum bill">
                      {r.min_bill_minor ? formatMoney(r.min_bill_minor, merchant.currency) : "None"}
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${r.active ? "badge-success" : "badge-neutral"}`}>
                        {r.active ? "Showing" : "Hidden"}
                      </span>
                    </td>
                    <td className="cell-actions">
                      <div className="flex gap-2 md:justify-end">
                        <RewardDialog reward={r} currency={merchant.currency} />
                        <ActionButton
                          action={toggleReward}
                          fields={{ id: r.id, active: String(!r.active) }}
                          label={r.active ? "Hide" : "Show"}
                          icon={r.active ? <EyeOff aria-hidden size={14} /> : <Eye aria-hidden size={14} />}
                          success={r.active ? `${r.name} is hidden from customers.` : `${r.name} is showing to customers.`}
                          confirm={
                            r.active
                              ? {
                                  title: `Hide ${r.name}?`,
                                  body: "Customers stop seeing it and can't claim it. Vouchers already claimed still work.",
                                  confirmLabel: "Hide reward",
                                }
                              : undefined
                          }
                        />
                      </div>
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
