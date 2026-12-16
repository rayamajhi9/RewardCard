"use client";

import { useActionState, useEffect, useRef } from "react";
import { claimVoucherCode } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

export default function CodeForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [message, action, pending] = useActionState(claimVoucherCode, null);
  const ok = message?.startsWith("Voucher ");
  useEffect(() => {
    if (ok) formRef.current?.reset();
  }, [ok, message]);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="sm:w-72">
          <label className="label" htmlFor="voucher-code">
            Code on the customer&apos;s phone
          </label>
          <input
            id="voucher-code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="3FA9C21B"
            aria-invalid={message && !ok ? true : undefined}
            className="input min-h-12 font-mono text-lg tracking-[0.2em] uppercase"
          />
        </div>
        <SubmitButton pending={pending} pendingLabel="Checking…" className="btn min-h-12">
          Use voucher
        </SubmitButton>
      </div>
      {message && <FormMessage tone={ok ? "success" : "error"}>{message}</FormMessage>}
    </form>
  );
}
