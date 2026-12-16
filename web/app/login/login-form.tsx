"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { FormMessage } from "@/components/ui/form-message";

// Email one-time code sign-in, for staff and customers alike.
export default function LoginForm() {
  const router = useRouter();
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

  const spinner = <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />;

  return (
    <div className="panel p-6">
      {step === "email" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          <div>
            <h1 className="text-xl font-semibold">Sign in</h1>
            <p className="mt-1 text-sm text-muted">We&apos;ll email you a code. New here? The same step creates your account.</p>
          </div>
          <div>
            <label className="label" htmlFor="email">
              Email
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
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-4">
          <div>
            <h1 className="text-xl font-semibold">Check your email</h1>
            <p className="mt-1 text-sm text-muted">
              We sent a code to <span className="font-medium text-ink">{email}</span>. It can take a minute to arrive.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="code">
              Code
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
            {busy ? "Checking…" : "Sign in"}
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
            Use a different email
          </button>
        </form>
      )}
    </div>
  );
}

// Only allow same-site paths, so the link can't send people elsewhere.
function safeNext(value: string | null): string {
  if (value && value.startsWith("/") && !value.startsWith("//")) return value;
  return "/dashboard";
}
