import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getMemberContext } from "@/lib/member";
import { translator } from "@/lib/i18n";
import { requestLang } from "@/lib/i18n/server";
import { Shell } from "@/app/m/[slug]/member-shell";
import CheckInButton from "./check-in-button";

export const metadata = { title: "Check in" };

type Place = { shop: string; slug: string; outlet: string; logo_url: string | null };

// The page an outlet's check-in poster opens: sign in, then one tap to check in.
export default async function CheckInPage({ params }: PageProps<"/c/[code]">) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("checkin_place", { p_code: code.slice(0, 32) });
  const place = data as Place | null;

  if (!place) {
    const t = translator(await requestLang({}));
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-3 px-6 text-center">
        <h1 className="text-xl font-semibold">{t("checkin.unknownTitle")}</h1>
        <p className="text-sm text-muted">{t("checkin.unknownBody")}</p>
        <Link className="btn mt-2 self-center" href="/me">
          {t("checkin.myCards")}
        </Link>
      </main>
    );
  }

  const { user, staff, membership, lang, t } = await getMemberContext(place.slug);
  return (
    <Shell name={place.shop} logo={place.logo_url} lang={lang}>
      <div className="panel flex flex-col items-center gap-3 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold">{t("checkin.title", { shop: place.shop })}</h1>
        <p className="text-sm text-muted">{t("checkin.at", { outlet: place.outlet })}</p>
        {!user ? (
          <>
            <p className="text-sm text-muted">{t("checkin.signInBody")}</p>
            <Link className="btn mt-1 min-h-11 w-full" href={`/login?next=${encodeURIComponent(`/c/${code}`)}`}>
              {t("card.signInOrJoin")}
            </Link>
          </>
        ) : staff ? (
          <>
            <p className="text-sm text-muted">{t("checkin.staffBody")}</p>
            <Link className="btn mt-1" href="/dashboard">
              {t("card.goToDashboard")}
            </Link>
          </>
        ) : (
          <>
            {!membership && <p className="text-sm text-muted">{t("checkin.joinsToo")}</p>}
            <CheckInButton code={code} slug={place.slug} />
          </>
        )}
      </div>
    </Shell>
  );
}
