import Link from "next/link";
import { unitOf } from "@/lib/currencies";
import { getMemberContext, unreadCount } from "@/lib/member";
import { MemberShell, Shell } from "./member-shell";
import OfferPopup from "./offer-popup";
import { nextMilestone, unlockedRate, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints } from "@/lib/money";
import JoinForm from "./join-form";
import { CardCode } from "./card-code";
import { LoyaltyCard } from "@/components/loyalty-card";
import { localeOf, type MessageKey, type T } from "@/lib/i18n";

function kindLabel(t: T, kind: string) {
  const key = `kind.${kind}` as MessageKey;
  const label = t(key);
  return label === key ? kind : label;
}

function greeting(t: T, timeZone: string) {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  return t(h < 12 ? "card.goodMorning" : h < 17 ? "card.goodAfternoon" : "card.goodEvening");
}

export default async function MemberCard({ params }: PageProps<"/m/[slug]">) {
  const { slug } = await params;
  const { supabase, merchant, user, staff, me, membership, lang, t } = await getMemberContext(slug);
  const money = (m: number) => formatMoney(m, merchant.currency);
  const shell = (body: React.ReactNode) => (
    <Shell name={merchant.name} logo={merchant.logo_url} lang={lang}>
      {body}
    </Shell>
  );

  if (!user) {
    return shell(
      <div className="panel flex flex-col items-center gap-3 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold">{t("card.signedOutTitle", { shop: merchant.name })}</h1>
        <p className="text-sm text-muted">{t("card.signedOutBody")}</p>
        <Link className="btn mt-1 min-h-11 w-full" href={`/login?next=/m/${slug}`}>
          {t("card.signInOrJoin")}
        </Link>
      </div>,
    );
  }

  // Staff opening their own shop's page see a note, not a join button:
  // the database also refuses to let staff join their own program.
  if (staff) {
    return shell(
      <div className="panel flex flex-col items-center gap-3 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold">{t("card.staffTitle")}</h1>
        <p className="text-sm text-muted">{t("card.staffBody", { email: user.email ?? "", shop: merchant.name })}</p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <Link className="btn" href="/dashboard">
            {t("card.goToDashboard")}
          </Link>
          <form action="/auth/signout" method="post">
            <button className="btn-quiet">{t("common.signOut")}</button>
          </form>
        </div>
      </div>,
    );
  }

  if (!membership) {
    return shell(
      <div className="panel flex flex-col gap-2 px-6 py-7">
        <h1 className="text-xl font-semibold">{t("card.joinTitle", { shop: merchant.name })}</h1>
        <p className="text-sm text-muted">{t("card.joinBody", { email: user.email ?? "" })}</p>
        <JoinForm slug={slug} name={me?.name ?? ""} />
      </div>,
    );
  }

  const nowIso = new Date().toISOString();
  const [{ data: rules }, { data: ledger }, { data: orders }, { data: offers }, unread] = await Promise.all([
    supabase
      .from("earning_rules")
      .select("id, kind, params")
      .eq("merchant_id", merchant.id)
      .lte("active_from", nowIso)
      .or(`active_to.is.null,active_to.gt.${nowIso}`),
    supabase
      .from("points_ledger")
      .select("id, kind, delta, order_id, created_at")
      .eq("membership_id", membership.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("orders").select("id, external_ref, ordered_at").eq("membership_id", membership.id),
    supabase
      .from("offers")
      .select("id, title, body, show_popup, ends_at")
      .eq("merchant_id", merchant.id)
      .lte("starts_at", nowIso)
      .gt("ends_at", nowIso)
      .order("ends_at"),
    unreadCount(membership.id),
  ]);
  const rate = unlockedRate((rules ?? []) as Rule[], membership.lifetime_spend_minor, membership.visit_count);
  const ms = nextMilestone((rules ?? []) as Rule[], membership.lifetime_spend_minor, membership.visit_count, money);
  const refs = new Map((orders ?? []).map((o) => [o.id, o.external_ref]));
  const orderedAt = new Map((orders ?? []).map((o) => [o.id, o.ordered_at as string]));
  const worth = Math.round((membership.points_balance * unitOf(merchant.currency)) / rate);

  const popup = (offers ?? []).find((o) => o.show_popup);
  const locale = localeOf(lang);
  const endDay = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: merchant.timezone });
  const milestone =
    ms &&
    (ms.kind === "spend"
      ? t("card.milestoneSpend", { amount: money(ms.remaining), rate: ms.rate })
      : t("card.milestoneVisits", { count: ms.remaining, rate: ms.rate }));

  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="" unread={unread} lang={lang}>
      {popup && <OfferPopup id={popup.id} title={popup.title} body={popup.body} />}
      <p className="text-lg font-semibold">
        {greeting(t, merchant.timezone)}
        {me?.name ? `, ${me.name.split(" ")[0]}` : ""}
      </p>
      <LoyaltyCard
        shop={merchant.name}
        holder={me?.name ?? undefined}
        points={formatPoints(membership.points_balance)}
        worth={money(worth)}
        rate={t("card.rate", { rate, amount: money(unitOf(merchant.currency)) })}
        progress={ms && milestone ? { label: milestone, pct: ms.pct } : undefined}
        labels={{ points: t("card.points"), progress: t("card.progressLabel"), worth: t("card.worth") }}
      />
      <CardCode code={membership.card_code} slug={slug} t={t} />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-line bg-line">
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs text-subtle">{t("card.visits")}</dt>
          <dd className="figure text-2xl">{formatPoints(membership.visit_count)}</dd>
        </div>
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs text-subtle">{t("card.spent")}</dt>
          <dd className="figure text-2xl">{money(membership.lifetime_spend_minor)}</dd>
        </div>
      </dl>
      {(offers ?? []).length > 0 && (
        <section aria-labelledby="offers-h" className="flex flex-col gap-3">
          <h2 id="offers-h" className="font-semibold">
            {t("card.offers")}
          </h2>
          {(offers ?? []).map((o) => (
            <article key={o.id} className="panel flex gap-3 p-4">
              <span aria-hidden className="w-1 shrink-0 rounded-full bg-points" />
              <div className="min-w-0">
                <h3 className="font-semibold">{o.title}</h3>
                {o.body && <p className="mt-1 text-sm whitespace-pre-line text-muted">{o.body}</p>}
                <p className="mt-2 text-xs text-subtle">{t("card.offerUntil", { date: endDay.format(new Date(o.ends_at)) })}</p>
              </div>
            </article>
          ))}
        </section>
      )}
      <section className="panel" aria-labelledby="history-h">
        <h2 id="history-h" className="border-b border-line px-4 py-3 font-semibold">
          {t("card.history")}
        </h2>
        <ul className="divide-y divide-line">
          {(ledger ?? []).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{kindLabel(t, l.kind)}</p>
                <p className="truncate text-xs text-subtle">
                  {l.order_id && refs.get(l.order_id) ? `${t("card.bill", { ref: refs.get(l.order_id) ?? "" })} · ` : ""}
                  {new Date((l.order_id && orderedAt.get(l.order_id)) || l.created_at).toLocaleString(locale, {
                    timeZone: merchant.timezone,
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <span className={`shrink-0 font-semibold tabular-nums ${l.delta > 0 ? "text-success" : "text-danger"}`}>
                {l.delta > 0 ? "+" : "−"}
                {formatPoints(Math.abs(l.delta))}
              </span>
            </li>
          ))}
          {(ledger ?? []).length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted">{t("card.noPoints")}</li>
          )}
        </ul>
      </section>
    </MemberShell>
  );
}
