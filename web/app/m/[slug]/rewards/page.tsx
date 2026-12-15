import { requireMember, unreadCount } from "@/lib/member";
import { formatPoints } from "@/lib/money";
import { rewardSummary, type Reward } from "@/lib/rewards";
import { MemberShell } from "../member-shell";
import ClaimButton from "./claim-button";
import { cancelMyVoucher } from "../actions";

type Voucher = { id: string; claim_code: string; status: string; points: number; created_at: string; reward: { name: string } | null };

const STATUS: Record<string, string> = {
  available: "Ready",
  pending: "Ready",
  fulfilled: "Used",
  cancelled: "Cancelled",
  expired: "Expired",
};

export default async function MemberRewards({ params }: PageProps<"/m/[slug]/rewards">) {
  const { slug } = await params;
  const { supabase, merchant, membership } = await requireMember(slug);
  const [{ data: rw }, { data: vs }, unread] = await Promise.all([
    supabase
      .from("rewards")
      .select("id, name, description, kind, value, points_cost, stock, active")
      .eq("merchant_id", merchant.id)
      .eq("active", true)
      .order("points_cost"),
    supabase
      .from("redemptions")
      .select("id, claim_code, status, points, created_at, reward:rewards(name)")
      .eq("membership_id", membership.id)
      .not("reward_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(50),
    unreadCount(membership.id),
  ]);
  const rewards = (rw ?? []) as Reward[];
  const vouchers = (vs ?? []) as unknown as Voucher[];
  const bal = membership.points_balance;
  const ready = vouchers.filter((v) => v.status === "available" || v.status === "pending");
  const used = vouchers.filter((v) => v.status === "fulfilled").length;
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: merchant.timezone });

  return (
    <MemberShell name={merchant.name} slug={slug} active="/rewards" unread={unread}>
      <div className="card text-center">
        <p className="label">You have</p>
        <p className="text-4xl font-semibold">{formatPoints(bal)} pts</p>
      </div>

      <section aria-labelledby="vouchers-h" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 id="vouchers-h" className="font-semibold">
            My vouchers
          </h2>
          <p className="text-xs text-stone-500">
            {ready.length} ready · {used} used
          </p>
        </div>
        {ready.map((v) => (
          <article key={v.id} className="card flex items-center justify-between gap-3 border-l-4 border-l-emerald-600">
            <div>
              <h3 className="font-semibold">{v.reward?.name ?? "Reward"}</h3>
              <p className="text-xs text-stone-500">Show this code at the counter</p>
              <p className="mt-1 font-mono text-2xl tracking-widest">{v.claim_code}</p>
            </div>
            <form action={cancelMyVoucher}>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="id" value={v.id} />
              <button className="btn-quiet text-xs">Cancel, return points</button>
            </form>
          </article>
        ))}
        {ready.length === 0 && <p className="text-sm text-stone-500">No vouchers ready. Claim a reward below.</p>}
      </section>

      <section aria-labelledby="catalogue-h" className="flex flex-col gap-3">
        <h2 id="catalogue-h" className="font-semibold">
          Rewards
        </h2>
        {rewards.map((r) => {
          const pct = Math.min(100, Math.round((bal * 100) / r.points_cost));
          const short = r.points_cost - bal;
          const soldOut = r.stock === 0;
          return (
            <article key={r.id} className="card">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">{r.name}</h3>
                <span className="whitespace-nowrap text-sm font-medium">{formatPoints(r.points_cost)} pts</span>
              </div>
              <p className="text-xs text-stone-500">
                {rewardSummary(r, merchant.currency)}
                {r.description ? ` · ${r.description}` : ""}
                {r.stock !== null && r.stock > 0 ? ` · ${r.stock} left` : ""}
              </p>
              {soldOut ? (
                <p className="mt-3 text-sm text-stone-500">All claimed for now.</p>
              ) : short > 0 ? (
                <div className="mt-3">
                  <div
                    className="h-2 rounded bg-stone-200"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Progress to ${r.name}`}
                  >
                    <div className="h-2 rounded bg-emerald-600" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-stone-600">{formatPoints(short)} more points to unlock</p>
                </div>
              ) : (
                <div className="mt-3">
                  <ClaimButton slug={slug} reward={r.id} name={r.name} cost={formatPoints(r.points_cost)} />
                </div>
              )}
            </article>
          );
        })}
        {rewards.length === 0 && (
          <p className="text-sm text-stone-500">{merchant.name} hasn&apos;t added any rewards yet.</p>
        )}
      </section>

      {vouchers.length > ready.length && (
        <section aria-labelledby="past-h" className="card p-0">
          <h2 id="past-h" className="px-5 pt-4 font-semibold">
            Past vouchers
          </h2>
          <ul className="mt-2 divide-y divide-stone-100">
            {vouchers
              .filter((v) => !ready.includes(v))
              .map((v) => (
                <li key={v.id} className="flex justify-between px-5 py-3 text-sm">
                  <span>
                    {v.reward?.name ?? "Reward"}
                    <span className="block text-xs text-stone-500">{day.format(new Date(v.created_at))}</span>
                  </span>
                  <span className="text-stone-600">{STATUS[v.status] ?? v.status}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </MemberShell>
  );
}
