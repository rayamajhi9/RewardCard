"use client";

import { useActionState } from "react";
import { fixPhone } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

export default function PhoneFixForm({ customer, suggestion }: { customer: string; suggestion: string | null }) {
  const [result, action, pending] = useActionState(fixPhone, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="customer" value={customer} />
      <label className="sr-only" htmlFor={`phone-${customer}`}>
        Phone number in international form
      </label>
      <input
        id={`phone-${customer}`}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        defaultValue={suggestion ?? ""}
        placeholder="+977 98XXXXXXXX"
        className="input w-44"
        required
      />
      <SubmitButton pending={pending} pendingLabel="Saving…" className="btn-quiet btn-sm">
        Save
      </SubmitButton>
      {result && "error" in result && <FormMessage tone="error">{result.error}</FormMessage>}
      {result && "ok" in result && <FormMessage tone="success">{result.ok}</FormMessage>}
    </form>
  );
}
