import Link from "next/link";
import { unitOf } from "@/lib/currencies";
import { getMemberContext, unreadCount } from "@/lib/member";
import { MemberShell, Shell } from "./member-shell";
import OfferPopup from "./offer-popup";
import { nextMilestone, unlockedRate, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints } from "@/lib/money";
import JoinForm from "./join-form";
import { LoyaltyCard } from "@/components/loyalty-card";

const KIND: Record<string, string> = {
  earn_order: "Points earned",
  earn_checkin: "Check-in",
  earn_signup: "Welcome bonus",
  redeem: "Points used",
  adjust: "Adjustment",
  reversal: "Correction",
  expire: "Expired",
};

function greeting(timeZone: string) {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function MemberCard({ params }: PageProps<"/m/[slug]">) {
  const { slug } = await params;
  const { supabase, merchant, user, staff, me, membership } = await getMemberContext(slug);
  const money = (m: number) => formatMoney(m, merchant.currency);
  const shell = (body: React.ReactNode) => <Shell name={merchant.name} logo={merchant.logo_url}>{body}</Shell>;

  if (!user) {
    return shell(
      <div className="panel flex flex-col items-center gap-3 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold">Your {merchant.name} rewards card</h1>
        <p className="text-sm text-muted">Sign in with your email to see your points, or to join if you&apos;re new.</p>
        <Link className="btn mt-1 min-h-11 w-full" href={`/login?next=/m/${slug}`}>
          Sign in or join
        </Link>
      </div>,
    );
  }

  // Staff opening their own shop's page see a note, not a join button:
  // the database also refuses to let staff join their own program.
  if (staff) {
    return shell(
      <div className="panel flex flex-col items-center gap-3 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold">This is your customers&apos; page</h1>
        <p className="text-sm text-muted">
          You&apos;re signed in as {user.email}, which works at {merchant.name}. Customers open this link to see their points.
          Staff accounts can&apos;t join their own shop&apos;s program.
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <Link className="btn" href="/dashboard">
            Go to dashboard
          </Link>
          <form action="/auth/signout" method="post">
            <button className="btn-quiet">Sign out</button>
          </form>
        </div>
      </div>,
    );
  }

  if (!membership) {
    return shell(
      <div className="panel flex flex-col gap-2 px-6 py-7">
        <h1 className="text-xl font-semibold">Join {merchant.name} rewards</h1>
        <p className="text-sm text-muted">
          Signed in as {user.email}. If the shop already added you with this email, your points appear as soon as you join.
        </p>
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
  const endDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: merchant.timezone });

  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="" unread={unread}>
      {popup && <OfferPopup id={popup.id} title={popup.title} body={popup.body} />}
      <p className="text-lg font-semibold">
        {greeting(merchant.timezone)}
        {me?.name ? `, ${me.name.split(" ")[0]}` : ""}
      </p>
      <LoyaltyCard
        shop={merchant.name}
        holder={me?.name ?? undefined}
        points={formatPoints(membership.points_balance)}
        worth={money(worth)}
        rate={`${rate} pts = ${money(100)}`}
        progress={ms ? { label: ms.label, pct: ms.pct } : undefined}
      />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-line bg-line">
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs text-subtle">Visits</dt>
          <dd className="figure text-2xl">{formatPoints(membership.visit_count)}</dd>
        </div>
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs text-subtle">Spent so far</dt>
          <dd className="figure text-2xl">{money(membership.lifetime_spend_minor)}</dd>
        </div>
      </dl>
      {(offers ?? []).length > 0 && (
        <section aria-labelledby="offers-h" className="flex flex-col gap-3">
          <h2 id="offers-h" className="font-semibold">
            Offers for you
          </h2>
          {(offers ?? []).map((o) => (
            <article key={o.id} className="panel flex gap-3 p-4">
              <span aria-hidden className="w-1 shrink-0 rounded-full bg-points" />
              <div className="min-w-0">
                <h3 className="font-semibold">{o.title}</h3>
                {o.body && <p className="mt-1 text-sm whitespace-pre-line text-muted">{o.body}</p>}
                <p className="mt-2 text-xs text-subtle">Until {endDay.format(new Date(o.ends_at))}</p>
              </div>
            </article>
          ))}
        </section>
      )}
      <section className="panel" aria-labelledby="history-h">
        <h2 id="history-h" className="border-b border-line px-4 py-3 font-semibold">
          Point history
        </h2>
        <ul className="divide-y divide-line">
          {(ledger ?? []).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{KIND[l.kind] ?? l.kind}</p>
                <p className="truncate text-xs text-subtle">
                  {l.order_id && refs.get(l.order_id) ? `Bill ${refs.get(l.order_id)} · ` : ""}
                  {new Date((l.order_id && orderedAt.get(l.order_id)) || l.created_at).toLocaleString("en-GB", {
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
            <li className="px-4 py-8 text-center text-sm text-muted">No points yet. You&apos;ll earn them on your next bill.</li>
          )}
        </ul>
      </section>
    </MemberShell>
  );
}
