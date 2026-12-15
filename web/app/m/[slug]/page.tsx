import Link from "next/link";
import { getMemberContext, unreadCount } from "@/lib/member";
import { MemberShell, Shell } from "./member-shell";
import OfferPopup from "./offer-popup";
import { nextMilestone, unlockedRate, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints } from "@/lib/money";
import JoinForm from "./join-form";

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
  const shell = (body: React.ReactNode) => <Shell name={merchant.name}>{body}</Shell>;

  if (!user) {
    return shell(
      <div className="card text-center">
        <h1 className="text-xl font-semibold">Your rewards card</h1>
        <p className="mt-2 text-sm text-stone-600">Sign in with your email to see your points or join.</p>
        <Link className="btn mt-4" href={`/login?next=/m/${slug}`}>
          Sign in
        </Link>
      </div>,
    );
  }

  // Staff opening their own shop's page see a note, not a join button:
  // the database also refuses to let staff join their own program.
  if (staff) {
    return shell(
      <div className="card text-center">
        <h1 className="text-xl font-semibold">This is your customers&apos; page</h1>
        <p className="mt-2 text-sm text-stone-600">
          You&apos;re signed in as {user.email}, which works at {merchant.name}. Customers open this link to see their
          points. Staff accounts can&apos;t join their own shop&apos;s program.
        </p>
        <div className="mt-4 flex justify-center gap-2">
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
      <div className="card text-center">
        <h1 className="text-xl font-semibold">Join {merchant.name} rewards</h1>
        <p className="mt-2 text-sm text-stone-600">
          Signed in as {user.email}. If the shop added you with this email, your points will appear once you join.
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
  const worth = Math.round((membership.points_balance * 100) / rate);

  const popup = (offers ?? []).find((o) => o.show_popup);
  const endDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: merchant.timezone });

  return (
    <MemberShell name={merchant.name} slug={slug} active="" unread={unread}>
      {popup && <OfferPopup id={popup.id} title={popup.title} body={popup.body} />}
      <div>
        <p className="text-lg font-semibold">
          {greeting(merchant.timezone)}
          {me?.name ? `, ${me.name.split(" ")[0]}` : ""}!
        </p>
      </div>
      <div className="card text-center">
        <p className="label">Points</p>
        <p className="text-5xl font-semibold">{formatPoints(membership.points_balance)}</p>
        <p className="mt-2 text-sm text-stone-600">
          Worth about {money(worth)} off your bill · {rate} pts = {money(100)}
        </p>
        {ms && (
          <div className="mt-4 text-left">
            <p className="text-xs text-stone-600">{ms.label}</p>
            <div className="mt-1 h-2 rounded bg-stone-200">
              <div className="h-2 rounded bg-emerald-600" style={{ width: `${ms.pct}%` }} />
            </div>
          </div>
        )}
        <p className="mt-4 text-xs text-stone-500">
          {membership.visit_count} visits · {money(membership.lifetime_spend_minor)} spent
        </p>
      </div>
      {(offers ?? []).length > 0 && (
        <section aria-labelledby="offers-h" className="flex flex-col gap-3">
          <h2 id="offers-h" className="font-semibold">
            Offers for you
          </h2>
          {(offers ?? []).map((o) => (
            <article key={o.id} className="card border-l-4 border-l-amber-500">
              <h3 className="font-semibold">{o.title}</h3>
              {o.body && <p className="mt-1 whitespace-pre-line text-sm text-stone-600">{o.body}</p>}
              <p className="mt-2 text-xs text-stone-500">Until {endDay.format(new Date(o.ends_at))}</p>
            </article>
          ))}
        </section>
      )}
      <section className="card p-0">
        <h2 className="px-5 pt-4 font-semibold">Point history</h2>
        <ul className="mt-2 divide-y divide-stone-100">
          {(ledger ?? []).map((l) => (
            <li key={l.id} className="flex items-center justify-between px-5 py-3 text-sm">
              <div>
                <p className="font-medium">{KIND[l.kind] ?? l.kind}</p>
                <p className="text-xs text-stone-500">
                  {l.order_id && refs.get(l.order_id) ? `Bill ${refs.get(l.order_id)} · ` : ""}
                  {new Date((l.order_id && orderedAt.get(l.order_id)) || l.created_at).toLocaleString("en", {
                    timeZone: merchant.timezone,
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <span className={l.delta > 0 ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
                {l.delta > 0 ? "+" : ""}
                {formatPoints(l.delta)}
              </span>
            </li>
          ))}
          {(ledger ?? []).length === 0 && <li className="px-5 py-6 text-center text-sm text-stone-500">No points yet.</li>}
        </ul>
      </section>
    </MemberShell>
  );
}
