import { Suspense } from "react";
import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-sm px-6 py-20">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
