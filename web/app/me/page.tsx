import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, Gift, Inbox, Ticket, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requestT } from "@/lib/i18n/server";
import { localeOf } from "@/lib/i18n";
import { unitOf } from "@/lib/currencies";
import { formatMoney, formatPoints } from "@/lib/money";
import { brandStyle } from "@/lib/brand";
import { EmptyState } from "@/components/ui/empty-state";
import { LangProvider } from "@/lib/i18n/client";
import PhoneLinkPanel from "./phone-link";
import type { PhoneLink } from "./actions";

export const metadata = { title: "My cards" };

type Card = {
  membership_id: string;
  slug: string;
  shop: string;
  logo_url: string | null;
  brand_color: string | null;
  currency: string;
  status: string;
  points_balance: number;
  rate: number;
  vouchers: number;
  unread: number;
  ready_rewards: number;
  next_reward: { name: string; points_cost: number } | null;
};

// Every card the signed-in customer holds. Each shop's points stay on its own
// card: nothing here adds balances up across shops.
export default async function MyCards() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/me");
  const [{ data: me }, { data, error }, staffRes, { data: isAdmin }, { data: nets }] = await Promise.all([
    supabase.rpc("my_profile"),
    supabase.rpc("my_cards"),
    supabase.from("staff").select("merchant_id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.rpc("is_platform_admin"),
    supabase.rpc("my_networks"),
  ]);
  const networks = (nets ?? []) as { slug: string; name: string }[];
  if (error) throw error;
  if (staffRes.error) throw staffRes.error;
  const staffCount = staffRes.count;
  const profile = me as { name: string | null; preferred_language: string | null; phone_link: PhoneLink | null } | null;
  const { lang, t } = await requestT({ customer: profile?.preferred_language });
  const locale = localeOf(lang);
  const cards = (data ?? []) as Card[];
  // staff who hold no cards themselves came to sign in to their business
  if (cards.length === 0 && (staffCount ?? 0) > 0) redirect("/dashboard");
  if (cards.length === 0 && isAdmin === true) redirect("/admin");
  if (cards.length === 0 && networks.length === 1 && (staffCount ?? 0) === 0) redirect(`/network/${networks[0].slug}`);

  return (
    <div lang={lang} className="min-h-screen bg-bg">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-md items-center gap-2.5 px-5 py-3">
          <span aria-hidden className="grid size-8 place-items-center rounded-[var(--radius-control)] bg-accent text-sm font-semibold text-on-accent">
            R
          </span>
          <p className="font-semibold">RewardCard</p>
          <form action="/auth/signout" method="post" className="ml-auto">
            <button className="btn-quiet btn-sm">{t("common.signOut")}</button>
          </form>
        </div>
      </header>
      <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-6">
        <div>
          <h1 className="text-2xl font-semibold">{t("me.title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("me.intro")}</p>
        </div>
        {cards.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={CreditCard}
              title={t("me.emptyTitle")}
              action={<Link href="/dashboard" className="btn-quiet btn-sm">{t("me.business")}</Link>}
            >
              {t("me.emptyBody")}
            </EmptyState>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {cards.map((c) => {
              const worth = Math.round((c.points_balance * unitOf(c.currency)) / (c.rate || 20));
              return (
                <li key={c.membership_id} style={brandStyle(c.brand_color)}>
                  <Link
                    href={`/m/${c.slug}`}
                    className="panel flex flex-col gap-3 p-4 transition-colors hover:bg-surface-muted active:bg-surface-muted"
                    aria-label={`${t("me.open")}: ${c.shop}`}
                  >
                    <div className="flex items-center gap-2.5">
                      {c.logo_url ? (
                        // a link the shop pasted in Settings; any https host, so a plain img
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.logo_url} alt="" className="size-9 rounded-[var(--radius-control)] object-contain" />
                      ) : (
                        <span aria-hidden className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-accent font-semibold text-on-accent">
                          {c.shop.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <p className="min-w-0 flex-1 truncate font-semibold">{c.shop}</p>
                      {c.status === "suspended" && <span className="badge badge-warning">{t("me.paused")}</span>}
                      <ChevronRight aria-hidden size={18} className="text-subtle" />
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="figure text-3xl font-semibold text-points-ink">
                        {formatPoints(c.points_balance, locale)} <span className="text-sm font-medium text-muted">{t("common.pts")}</span>
                      </p>
                      <p className="text-sm text-muted">{t("me.worth", { amount: formatMoney(worth, c.currency, locale) })}</p>
                    </div>
                    <ul className="flex flex-col gap-1 text-sm text-muted">
                      {c.ready_rewards > 0 && (
                        <li className="flex items-center gap-2"><Gift aria-hidden size={16} />{t("me.ready", { count: c.ready_rewards })}</li>
                      )}
                      {c.ready_rewards === 0 && c.next_reward && (
                        <li className="flex items-center gap-2">
                          <Gift aria-hidden size={16} />
                          {t("me.next", { points: formatPoints(c.next_reward.points_cost - c.points_balance, locale), reward: c.next_reward.name })}
                        </li>
                      )}
                      {c.vouchers > 0 && (
                        <li className="flex items-center gap-2"><Ticket aria-hidden size={16} />{t("me.vouchers", { count: c.vouchers })}</li>
                      )}
                      {c.unread > 0 && (
                        <li className="flex items-center gap-2"><Inbox aria-hidden size={16} />{t("me.unread", { count: c.unread })}</li>
                      )}
                    </ul>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <LangProvider lang={lang}>
          <PhoneLinkPanel initial={profile?.phone_link ?? null} locale={locale} />
        </LangProvider>
        <Link href="/me/account" className="btn-quiet self-start">
          <UserRound aria-hidden size={16} /> {t("account.link")}
        </Link>
        {(staffCount ?? 0) > 0 && (
          <Link href="/dashboard" className="btn-quiet self-start">{t("me.staffLink")}</Link>
        )}
        {networks.map((n) => (
          <Link key={n.slug} href={`/network/${n.slug}`} className="btn-quiet self-start">{n.name}: network admin</Link>
        ))}
      </main>
    </div>
  );
}
