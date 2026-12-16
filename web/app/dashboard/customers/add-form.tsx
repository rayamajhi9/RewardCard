"use client";

import { useActionState, useEffect, useRef } from "react";
import { UserPlus } from "lucide-react";
import { addCustomer } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

export default function AddCustomerForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [message, action, pending] = useActionState(addCustomer, null);
  const ok = message?.startsWith("Customer added");
  useEffect(() => {
    if (ok) formRef.current?.reset();
  }, [ok, message]);
  return (
    <form ref={formRef} action={action} className="panel panel-pad flex flex-col gap-3" aria-labelledby="add-h">
      <h2 id="add-h" className="panel-title">
        Add a customer
      </h2>
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="name">
            Full name
          </label>
          <input id="name" name="name" autoComplete="off" className="input" />
        </div>
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="contact">
            Email or phone <span className="text-subtle">(required)</span>
          </label>
          <input id="contact" name="contact" required autoComplete="off" className="input" />
        </div>
        <SubmitButton pending={pending} pendingLabel="Adding…">
          <UserPlus aria-hidden size={16} /> Add customer
        </SubmitButton>
      </div>
      {message && <FormMessage tone={ok ? "success" : "error"}>{message}</FormMessage>}
    </form>
  );
}
