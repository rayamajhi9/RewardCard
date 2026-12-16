import { requireMember, unreadCount } from "@/lib/member";
import { MemberShell } from "../member-shell";
import PrefsForm from "./prefs-form";
import LanguageForm from "./language-form";
import { LANGUAGES } from "@/lib/i18n";

export default async function Settings({ params }: PageProps<"/m/[slug]/settings">) {
  const { slug } = await params;
  const { merchant, membership, me, user, lang, t } = await requireMember(slug);
  const unread = await unreadCount(membership.id);
  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/settings" unread={unread} lang={lang}>
      <div>
        <h1 className="text-lg font-semibold">{t("settings.title")}</h1>
        <p className="text-sm text-muted">{t("settings.signedInAs", { email: user.email ?? "" })}</p>
      </div>
      <section className="panel p-5" aria-label={t("settings.details")}>
        <PrefsForm
          slug={slug}
          name={me?.name ?? ""}
          marketing={membership.marketing_opt_in}
          leaderboard={membership.show_on_leaderboard}
        />
      </section>
      {LANGUAGES.length > 1 && (
        <section className="panel p-5" aria-label={t("settings.language")}>
          <LanguageForm slug={slug} current={me?.preferred_language ?? lang} />
        </section>
      )}
    </MemberShell>
  );
}
