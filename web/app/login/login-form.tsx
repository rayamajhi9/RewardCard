"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

// Email one-time code sign-in, for staff and customers alike.
export default function LoginForm() {
  const router = useRouter();
  const t = useT();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) return setError(error.message);
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    // join any shop that invited this email; a failure here shouldn't block sign-in
    await supabase.rpc("accept_invites").then(
      () => undefined,
      () => undefined,
    );
    router.replace(next);
    router.refresh();
  }

  const [sentBefore, sentAfter = ""] = t("login.checkBody").split("{email}");
  const spinner = <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />;

  return (
    <div className="panel p-6">
      {step === "email" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          <div>
            <h1 className="text-xl font-semibold">{t("login.title")}</h1>
            <p className="mt-1 text-sm text-muted">{t("login.intro")}</p>
          </div>
          <div>
            <label className="label" htmlFor="email">
              {t("login.email")}
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              autoFocus
              className="input min-h-11"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <button className="btn min-h-11" disabled={busy}>
            {busy ? spinner : <Mail aria-hidden size={16} />}
            {busy ? t("login.sending") : t("login.send")}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-4">
          <div>
            <h1 className="text-xl font-semibold">{t("login.checkTitle")}</h1>
            <p className="mt-1 text-sm text-muted">
              {sentBefore}
              <span className="font-medium text-ink">{email}</span>
              {sentAfter}
            </p>
          </div>
          <div>
            <label className="label" htmlFor="code">
              {t("login.code")}
            </label>
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              className="input min-h-12 text-center font-mono text-xl tracking-[0.4em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))}
            />
          </div>
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <button className="btn min-h-11" disabled={busy}>
            {busy && spinner}
            {busy ? t("login.checking") : t("login.submit")}
          </button>
          <button
            type="button"
            className="btn-ghost self-center"
            onClick={() => {
              setStep("email");
              setCode("");
              setError(null);
            }}
          >
            {t("login.otherEmail")}
          </button>
        </form>
      )}
    </div>
  );
}

// Only allow same-site paths, so the link can't send people elsewhere.
function safeNext(value: string | null): string {
  if (value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) return value;
  // My cards; staff with no cards of their own go on to the dashboard from there
  return "/me";
}
