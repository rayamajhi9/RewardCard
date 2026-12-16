import { requireMember, unreadCount } from "@/lib/member";
import { formatPoints } from "@/lib/money";
import { rewardSummary, type Reward } from "@/lib/rewards";
import { MemberShell } from "../member-shell";
import ClaimButton from "./claim-button";
import CancelVoucher from "./cancel-voucher";
import { Progress } from "@/components/ui/progress";
import { localeOf, type MessageKey } from "@/lib/i18n";

type Voucher = {
  id: string;
  claim_code: string;
  status: string;
  points: number;
  created_at: string;
  reward: { name: string } | null;
};

const STATUS: Record<string, MessageKey> = {
  available: "voucher.ready",
  pending: "voucher.ready",
  fulfilled: "voucher.used",
  cancelled: "voucher.cancelled",
  expired: "voucher.expired",
};

export default async function MemberRewards({ params }: PageProps<"/m/[slug]/rewards">) {
  const { slug } = await params;
  const { supabase, merchant, membership, lang, t } = await requireMember(slug);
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
  const day = new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium", timeZone: merchant.timezone });

  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/rewards" unread={unread} lang={lang}>
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">{t("rewards.title")}</h1>
        <p className="flex items-baseline gap-1.5 text-sm text-muted">
          {(() => {
            const [before, after = ""] = t("rewards.youHave").split("{points}");
            return (
              <>
                {before}
                <span className="figure text-xl text-points-ink">{formatPoints(bal)}</span>
                {after}
              </>
            );
          })()}
        </p>
      </div>

      <section aria-labelledby="vouchers-h" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 id="vouchers-h" className="font-semibold">
            {t("rewards.myVouchers")}
          </h2>
          <p className="text-xs text-subtle">
            {t("rewards.readyUsed", { ready: ready.length, used })}
          </p>
        </div>
        {ready.map((v) => (
          <article
            key={v.id}
            className="stub-notch flex flex-col gap-3 rounded-[var(--radius-panel)] border border-dashed border-points-ink/40 bg-points-soft px-5 py-4"
          >
            <div>
              <h3 className="font-semibold">{v.reward?.name ?? t("common.reward")}</h3>
              <p className="text-xs text-muted">{t("rewards.showCode")}</p>
            </div>
            <p className="font-mono text-3xl font-semibold tracking-[0.2em] text-ink">{v.claim_code}</p>
            <CancelVoucher slug={slug} id={v.id} points={formatPoints(v.points)} />
          </article>
        ))}
        {ready.length === 0 && (
          <p className="text-sm text-muted">{t("rewards.noVouchers")}</p>
        )}
      </section>

      <section aria-labelledby="catalogue-h" className="flex flex-col gap-3">
        <h2 id="catalogue-h" className="font-semibold">
          {t("rewards.claimWithPoints")}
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
                  {formatPoints(r.points_cost)} {t("common.pts")}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-subtle">
                {rewardSummary(r, merchant.currency, t)}
                {r.description ? ` · ${r.description}` : ""}
                {r.stock !== null && r.stock > 0 ? ` · ${t("rewards.left", { count: r.stock })}` : ""}
              </p>
              {soldOut ? (
                <p className="mt-3 text-sm text-muted">{t("rewards.soldOut")}</p>
              ) : short > 0 ? (
                <div className="mt-3 flex flex-col gap-1.5">
                  <Progress value={pct} label={t("rewards.progressTo", { reward: r.name })} />
                  <p className="text-xs text-muted">{t("rewards.moreToGo", { points: formatPoints(short) })}</p>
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
          <p className="panel px-4 py-6 text-center text-sm text-muted">{t("rewards.none", { shop: merchant.name })}</p>
        )}
      </section>

      {vouchers.length > ready.length && (
        <section aria-labelledby="past-h" className="panel">
          <h2 id="past-h" className="border-b border-line px-4 py-3 font-semibold">
            {t("rewards.past")}
          </h2>
          <ul className="divide-y divide-line">
            {vouchers
              .filter((v) => !ready.includes(v))
              .map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span>
                    {v.reward?.name ?? t("common.reward")}
                    <span className="block text-xs text-subtle">{day.format(new Date(v.created_at))}</span>
                  </span>
                  <span className="badge badge-neutral">{STATUS[v.status] ? t(STATUS[v.status]) : v.status}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </MemberShell>
  );
}
