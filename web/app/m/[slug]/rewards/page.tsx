import { requireMember, unreadCount } from "@/lib/member";
import { formatPoints } from "@/lib/money";
import { rewardSummary, type Reward } from "@/lib/rewards";
import { MemberShell } from "../member-shell";
import ClaimButton from "./claim-button";
import CancelVoucher from "./cancel-voucher";
import { Progress } from "@/components/ui/progress";

type Voucher = {
  id: string;
  claim_code: string;
  status: string;
  points: number;
  created_at: string;
  reward: { name: string } | null;
};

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
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/rewards" unread={unread}>
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">Rewards</h1>
        <p className="flex items-baseline gap-1.5 text-sm text-muted">
          You have <span className="figure text-xl text-points-ink">{formatPoints(bal)}</span> pts
        </p>
      </div>

      <section aria-labelledby="vouchers-h" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 id="vouchers-h" className="font-semibold">
            My vouchers
          </h2>
          <p className="text-xs text-subtle">
            {ready.length} ready, {used} used
          </p>
        </div>
        {ready.map((v) => (
          <article
            key={v.id}
            className="stub-notch flex flex-col gap-3 rounded-[var(--radius-panel)] border border-dashed border-points-ink/40 bg-points-soft px-5 py-4"
          >
            <div>
              <h3 className="font-semibold">{v.reward?.name ?? "Reward"}</h3>
              <p className="text-xs text-muted">Show this code at the counter</p>
            </div>
            <p className="font-mono text-3xl font-semibold tracking-[0.2em] text-ink">{v.claim_code}</p>
            <CancelVoucher slug={slug} id={v.id} points={formatPoints(v.points)} />
          </article>
        ))}
        {ready.length === 0 && (
          <p className="text-sm text-muted">No vouchers ready. Claim a reward below when you have enough points.</p>
        )}
      </section>

      <section aria-labelledby="catalogue-h" className="flex flex-col gap-3">
        <h2 id="catalogue-h" className="font-semibold">
          Claim with points
        </h2>
        {rewards.map((r) => {
          const pct = Math.min(100, Math.round((bal * 100) / r.points_cost));
          const short = r.points_cost - bal;
          const soldOut = r.stock === 0;
          return (
            <article key={r.id} className="panel p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">{r.name}</h3>
                <span className="text-sm font-semibold whitespace-nowrap text-points-ink tabular-nums">
                  {formatPoints(r.points_cost)} pts
                </span>
              </div>
              <p className="mt-0.5 text-xs text-subtle">
                {rewardSummary(r, merchant.currency)}
                {r.description ? ` · ${r.description}` : ""}
                {r.stock !== null && r.stock > 0 ? ` · ${r.stock} left` : ""}
              </p>
              {soldOut ? (
                <p className="mt-3 text-sm text-muted">All claimed for now.</p>
              ) : short > 0 ? (
                <div className="mt-3 flex flex-col gap-1.5">
                  <Progress value={pct} label={`Progress to ${r.name}`} />
                  <p className="text-xs text-muted">{formatPoints(short)} more points to go</p>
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
          <p className="panel px-4 py-6 text-center text-sm text-muted">{merchant.name} hasn&apos;t added any rewards yet.</p>
        )}
      </section>

      {vouchers.length > ready.length && (
        <section aria-labelledby="past-h" className="panel">
          <h2 id="past-h" className="border-b border-line px-4 py-3 font-semibold">
            Past vouchers
          </h2>
          <ul className="divide-y divide-line">
            {vouchers
              .filter((v) => !ready.includes(v))
              .map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span>
                    {v.reward?.name ?? "Reward"}
                    <span className="block text-xs text-subtle">{day.format(new Date(v.created_at))}</span>
                  </span>
                  <span className="badge badge-neutral">{STATUS[v.status] ?? v.status}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </MemberShell>
  );
}
