import { Suspense } from "react";
import Link from "next/link";
import LoginForm from "./login-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-5 py-12">
      <Link href="/" className="text-sm font-semibold text-accent">
        RewardCard
      </Link>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="text-xs text-subtle">The same sign-in works for shop staff and for customers. No password needed.</p>
    </main>
  );
}
