import Link from "next/link";
import { requestT } from "@/lib/i18n/server";

export const metadata = { title: "Account deleted" };

// Shown once after "Delete my account". The person is signed out by now.
export default async function Deleted() {
  const { lang, t } = await requestT({});
  return (
    <main lang={lang} className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-3 px-5 py-10">
      <h1 className="text-2xl font-semibold">{t("account.deletedTitle")}</h1>
      <p className="text-muted">{t("account.deletedBody")}</p>
      <Link href="/" className="btn-quiet self-start">{t("account.home")}</Link>
    </main>
  );
}
