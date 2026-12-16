import { requireStaffMerchant } from "@/lib/session";
import { formatPoints } from "@/lib/money";
import { rewardSummary, type Reward } from "@/lib/rewards";
import RewardForm from "./reward-form";
import { toggleReward } from "./actions";

export default async function RewardsPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const { data, error } = await supabase
    .from("rewards")
    .select("id, name, description, kind, value, points_cost, stock, min_bill_minor, active")
    .eq("merchant_id", merchant.id)
    .order("points_cost");
  if (error) throw error;
  const rewards = (data ?? []) as Reward[];
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Rewards</h1>
        <p className="mt-1 max-w-3xl text-sm text-stone-600">
          Things customers can claim with their points. A claim takes the points straight away and gives the
          customer a voucher code to show at the counter. This is separate from spending points as a discount at
          the till.
        </p>
      </div>
      <section className="card">
        <h2 className="mb-3 font-semibold">Add a reward</h2>
        <RewardForm currency={merchant.currency} />
      </section>
      <section className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Reward</th>
              <th>Points</th>
              <th>Stock</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rewards.map((r) => (
              <tr key={r.id} className={r.active ? "" : "text-subtle"}>
                <td>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-stone-500">
                    {rewardSummary(r, merchant.currency)}
                    {r.description ? ` · ${r.description}` : ""}
                  </div>
                </td>
                <td>{formatPoints(r.points_cost)}</td>
                <td>{r.stock ?? "Unlimited"}</td>
                <td>{r.active ? "Showing" : "Hidden"}</td>
                <td>
                  <div className="flex flex-wrap justify-end gap-2">
                    <form action={toggleReward}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="active" value={String(!r.active)} />
                      <button className="btn-quiet">{r.active ? "Hide" : "Show"}</button>
                    </form>
                  </div>
                  <div className="mt-2">
                    <RewardForm reward={r} currency={merchant.currency} />
                  </div>
                </td>
              </tr>
            ))}
            {rewards.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-stone-500">
                  No rewards yet. Add one above, for example a free coffee for 775 points.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
