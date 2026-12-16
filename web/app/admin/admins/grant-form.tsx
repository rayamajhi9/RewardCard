"use client";

import { useActionState } from "react";
import { grantAdmin } from "../actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

export function GrantForm() {
  const [state, action] = useActionState(grantAdmin, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div className="min-w-56 flex-1">
        <label className="label" htmlFor="g-email">
          Email they sign in with
        </label>
        <input id="g-email" name="email" type="email" required maxLength={200} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="g-role">
          Role
        </label>
        <select id="g-role" name="role" defaultValue="support" className="input">
          <option value="support">Support (view only)</option>
          <option value="owner">Owner</option>
        </select>
      </div>
      <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
      <div className="basis-full">
        {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
        {state?.ok && <FormMessage tone="success">{state.ok}</FormMessage>}
        <p className="mt-1 text-xs text-subtle">They need to have signed in to RewardCard once.</p>
      </div>
    </form>
  );
}
