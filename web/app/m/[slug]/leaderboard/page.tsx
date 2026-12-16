import Link from "next/link";
import { requireMember, unreadCount } from "@/lib/member";
import { formatPoints } from "@/lib/money";
import { MemberShell } from "../member-shell";
import { localeOf } from "@/lib/i18n";

type Row = { rank: number; display_name: string; points_earned: number; is_me: boolean };

export default async function Leaderboard({ params }: PageProps<"/m/[slug]/leaderboard">) {
  const { slug } = await params;
  const { supabase, merchant, membership, lang, t } = await requireMember(slug);
  const [{ data, error }, unread] = await Promise.all([
    supabase.rpc("leaderboard", { p_slug: slug }),
    unreadCount(membership.id),
  ]);
  const rows = (data ?? []) as Row[];
  const month = new Intl.DateTimeFormat(localeOf(lang), { month: "long", year: "numeric", timeZone: merchant.timezone }).format(
    new Date(),
  );
  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/leaderboard" unread={unread} lang={lang}>
      <div>
        <h1 className="text-lg font-semibold">{t("top.title", { month })}</h1>
        <p className="text-sm text-muted">{t("top.subtitle")}</p>
      </div>
      <section className="panel" aria-label={t("top.label")}>
        {error ? (
          <p role="alert" className="px-4 py-8 text-center text-sm text-danger">
            {t("top.error")}
          </p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            {t("top.empty")}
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
                  {r.is_me && <span className="text-points-ink"> {t("top.you")}</span>}
                </span>
                <span className="tabular-nums">{formatPoints(r.points_earned)} {t("common.pts")}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <p className="text-center text-xs text-subtle">
        {t("top.privacy")} {membership.show_on_leaderboard ? t("top.visible") : t("top.hidden")}{" "}
        <Link href={`/m/${slug}/settings`} className="font-medium text-accent underline">
          {t("top.change")}
        </Link>
      </p>
    </MemberShell>
  );
}
