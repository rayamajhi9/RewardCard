import Link from "next/link";
import { requireMember, unreadCount } from "@/lib/member";
import { formatPoints } from "@/lib/money";
import { MemberShell } from "../member-shell";

type Row = { rank: number; display_name: string; points_earned: number; is_me: boolean };

export default async function Leaderboard({ params }: PageProps<"/m/[slug]/leaderboard">) {
  const { slug } = await params;
  const { supabase, merchant, membership } = await requireMember(slug);
  const [{ data, error }, unread] = await Promise.all([
    supabase.rpc("leaderboard", { p_slug: slug }),
    unreadCount(membership.id),
  ]);
  const rows = (data ?? []) as Row[];
  const month = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: merchant.timezone }).format(
    new Date(),
  );
  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/leaderboard" unread={unread}>
      <div>
        <h1 className="text-lg font-semibold">Top members, {month}</h1>
        <p className="text-sm text-muted">Points earned from bills and check-ins this month.</p>
      </div>
      <section className="panel" aria-label="Top members">
        {error ? (
          <p role="alert" className="px-4 py-8 text-center text-sm text-danger">
            The list didn&apos;t load. Pull down to refresh, or try again in a minute.
          </p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            No points earned yet this month. Your next bill could put you first.
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {rows.map((r) => (
              <li
                key={`${r.rank}-${r.display_name}-${r.is_me}`}
                className={`flex items-center gap-3 px-4 py-3 text-sm ${r.is_me ? "bg-points-soft font-semibold" : ""}`}
              >
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums ${
                    r.rank <= 3 ? "bg-points text-ink" : "bg-surface-muted text-muted ring-1 ring-line"
                  }`}
                >
                  {r.rank}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {r.display_name}
                  {r.is_me && <span className="text-points-ink"> (you)</span>}
                </span>
                <span className="tabular-nums">{formatPoints(r.points_earned)} pts</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <p className="text-center text-xs text-subtle">
        Only first names and initials are shown.{" "}
        {membership.show_on_leaderboard ? "Others can see you here. " : "You're hidden from others. "}
        <Link href={`/m/${slug}/settings`} className="font-medium text-accent underline">
          Change this
        </Link>
      </p>
    </MemberShell>
  );
}
