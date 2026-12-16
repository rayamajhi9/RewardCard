import { Suspense } from "react";
import Link from "next/link";
import LoginForm from "./login-form";
import { requestT } from "@/lib/i18n/server";
import { LangProvider } from "@/lib/i18n/client";

export const metadata = { title: "Sign in" };

// Language: the customer's cookie, then the browser (no shop is known here).
export default async function LoginPage() {
  const { lang, t } = await requestT();
  return (
    <LangProvider lang={lang}>
      <main lang={lang} className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-5 py-12">
        <Link href="/" className="text-sm font-semibold text-accent">
          RewardCard
        </Link>
        <Suspense>
          <LoginForm />
        </Suspense>
        <p className="text-xs text-subtle">{t("login.footer")}</p>
      </main>
    </LangProvider>
  );
}
