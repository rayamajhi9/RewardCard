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
    <MemberShell name={merchant.name} slug={slug} active="/leaderboard" unread={unread}>
      <section className="card p-0">
        <div className="px-5 pt-4">
          <h1 className="font-semibold">Top members, {month}</h1>
          <p className="text-xs text-stone-500">Points earned from bills and check-ins this month.</p>
        </div>
        {error ? (
          <p className="px-5 py-6 text-sm text-red-700">Couldn&apos;t load the list. Please try again.</p>
        ) : (
          <ol className="mt-2 divide-y divide-stone-100">
            {rows.map((r) => (
              <li
                key={`${r.rank}-${r.display_name}-${r.is_me}`}
                className={`flex items-center gap-3 px-5 py-3 text-sm ${r.is_me ? "bg-emerald-50 font-semibold" : ""}`}
              >
                <span className="w-6 text-right tabular-nums text-stone-500">{r.rank}</span>
                <span className="flex-1">
                  {r.display_name}
                  {r.is_me && " (you)"}
                </span>
                <span className="tabular-nums">{formatPoints(r.points_earned)} pts</span>
              </li>
            ))}
            {rows.length === 0 && (
              <li className="px-5 py-6 text-center text-stone-500">No points earned yet this month. Be the first!</li>
            )}
          </ol>
        )}
      </section>
      <p className="text-center text-xs text-stone-500">
        Only first names and initials are shown.{" "}
        {membership.show_on_leaderboard ? "Others can see you here. " : "You're hidden from others. "}
        <Link href={`/m/${slug}/settings`} className="underline">
          Change this
        </Link>
      </p>
    </MemberShell>
  );
}
