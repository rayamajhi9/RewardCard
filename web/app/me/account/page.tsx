import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Download, History, Trash2, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requestT } from "@/lib/i18n/server";
import { localeOf } from "@/lib/i18n";
import { LangProvider } from "@/lib/i18n/client";
import { formatPhone } from "@/lib/phone";
import DeleteAccount from "./delete-account";

export const metadata = { title: "My account" };

type Choice = { at: string; shop: string | null; choice: string; old_value: string | null; new_value: string | null; who: string };

// The customer's own account: details, a copy of their data, their consent
// history, and deleting the account.
export default async function MyAccount() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/me/account");
  const [{ data: me }, { data: log, error }, staffRes] = await Promise.all([
    supabase.rpc("my_profile"),
    supabase.rpc("my_consent_log", { p_limit: 50 }),
    supabase.from("staff").select("merchant_id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  if (error) throw error;
  const profile = me as { name: string | null; email: string | null; phone: string | null; preferred_language: string | null } | null;
  const { lang, t } = await requestT({ customer: profile?.preferred_language });
  const locale = localeOf(lang);
  const choices = (log ?? []) as Choice[];
  const isStaff = (staffRes.count ?? 0) > 0;
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const label = (c: string) =>
    c === "marketing" ? t("account.choiceMarketing")
    : c === "leaderboard" ? t("account.choiceLeaderboard")
    : c === "phone_link" ? t("account.choicePhoneLink")
    : c;
  const value = (v: string | null) => (v === "true" ? t("account.on") : v === "false" ? t("account.off") : v ?? "");
  const who = (w: string) => (w === "you" ? t("account.byYou") : w === "shop" ? t("account.byShop") : t("account.byStart"));

  return (
    <div lang={lang} className="min-h-screen bg-bg">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-md items-center gap-2.5 px-5 py-3">
          <Link href="/me" className="btn-quiet btn-sm">
            <ArrowLeft aria-hidden size={16} /> {t("common.allCards")}
          </Link>
          <form action="/auth/signout" method="post" className="ml-auto">
            <button className="btn-quiet btn-sm">{t("common.signOut")}</button>
          </form>
        </div>
      </header>
      <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-6">
        <h1 className="text-2xl font-semibold">{t("account.title")}</h1>

        <section aria-labelledby="details-h" className="panel flex flex-col gap-2 p-4">
          <h2 id="details-h" className="flex items-center gap-2 font-semibold">
            <UserRound aria-hidden size={16} /> {t("account.details")}
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">{t("account.name")}</dt>
            <dd>{profile?.name || "—"}</dd>
            <dt className="text-muted">{t("account.email")}</dt>
            <dd className="break-all">{profile?.email || user.email || "—"}</dd>
            <dt className="text-muted">{t("account.phone")}</dt>
            <dd>{profile?.phone ? formatPhone(profile.phone) : "—"}</dd>
          </dl>
        </section>

        <section aria-labelledby="download-h" className="panel flex flex-col gap-2 p-4">
          <h2 id="download-h" className="flex items-center gap-2 font-semibold">
            <Download aria-hidden size={16} /> {t("account.download")}
          </h2>
          <p className="text-sm text-muted">{t("account.downloadBody")}</p>
          {/* a plain link: the browser saves the file the route sends */}
          <a href="/me/export" className="btn-quiet min-h-11 self-start" download>
            {t("account.downloadButton")}
          </a>
        </section>

        <section aria-labelledby="choices-h" className="panel flex flex-col gap-2 p-4">
          <h2 id="choices-h" className="flex items-center gap-2 font-semibold">
            <History aria-hidden size={16} /> {t("account.choices")}
          </h2>
          {choices.length === 0 ? (
            <p className="text-sm text-muted">{t("account.noChoices")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {choices.map((c, i) => (
                <li key={i} className="flex flex-col py-2">
                  <span>
                    <span className="font-medium">{c.shop ?? "RewardCard"}</span>: {label(c.choice)}{" "}
                    {c.old_value !== null ? `${value(c.old_value)} → ${value(c.new_value)}` : value(c.new_value)}
                  </span>
                  <span className="text-xs text-subtle">
                    {when.format(new Date(c.at))} · {who(c.who)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="delete-h" className="panel flex flex-col gap-2 p-4">
          <h2 id="delete-h" className="flex items-center gap-2 font-semibold">
            <Trash2 aria-hidden size={16} /> {t("account.delete")}
          </h2>
          {isStaff ? (
            <p className="text-sm text-muted">{t("account.staffCant")}</p>
          ) : (
            <LangProvider lang={lang}>
              <DeleteAccount />
            </LangProvider>
          )}
        </section>
      </main>
    </div>
  );
}
