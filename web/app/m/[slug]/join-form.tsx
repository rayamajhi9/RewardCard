"use client";

import { useActionState } from "react";
import { joinProgram } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

export default function JoinForm({ slug, name }: { slug: string; name: string }) {
  const [error, action, pending] = useActionState(joinProgram, null);
  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <div>
        <label className="label" htmlFor="name">
          Your name
        </label>
        <input id="name" name="name" required defaultValue={name} autoComplete="name" className="input min-h-11" />
      </div>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <SubmitButton pending={pending} pendingLabel="Joining…" className="btn min-h-11">
        Join and get my card
      </SubmitButton>
    </form>
  );
}
