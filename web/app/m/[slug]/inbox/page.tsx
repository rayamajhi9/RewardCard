import { requireMember } from "@/lib/member";
import { MemberShell } from "../member-shell";
import MarkRead from "./mark-read";
import { localeOf } from "@/lib/i18n";

type Note = { id: string; kind: string; title: string; body: string; read_at: string | null; created_at: string };

export default async function Inbox({ params }: PageProps<"/m/[slug]/inbox">) {
  const { slug } = await params;
  const { supabase, merchant, membership, lang, t } = await requireMember(slug);
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, title, body, read_at, created_at")
    .eq("membership_id", membership.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const notes = (data ?? []) as Note[];
  const unread = notes.filter((n) => !n.read_at).length;
  const when = new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium", timeStyle: "short", timeZone: merchant.timezone });
  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/inbox" unread={unread} lang={lang}>
      <MarkRead slug={slug} unread={unread} />
      <h1 className="text-lg font-semibold">{t("inbox.title")}</h1>
      <section className="panel" aria-label={t("inbox.messages")}>
        {notes.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            {t("inbox.empty", { shop: merchant.name })}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {notes.map((n) => (
              <li key={n.id} className={`flex gap-3 px-4 py-3.5 ${n.read_at ? "" : "bg-accent-soft/40"}`}>
                <span className={`mt-2 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-accent"}`} />
                <div className="min-w-0">
                  <p className="font-medium">
                    {n.title}
                    {!n.read_at && <span className="sr-only"> {t("inbox.new")}</span>}
                  </p>
                  <p className="text-sm break-words whitespace-pre-line text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-subtle">{when.format(new Date(n.created_at))}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </MemberShell>
  );
}
