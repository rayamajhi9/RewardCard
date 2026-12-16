"use client";

import { useActionState } from "react";
import { joinProgram } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

export default function JoinForm({ slug, name }: { slug: string; name: string }) {
  const [error, action, pending] = useActionState(joinProgram, null);
  const t = useT();
  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <div>
        <label className="label" htmlFor="name">
          {t("common.yourName")}
        </label>
        <input id="name" name="name" required defaultValue={name} autoComplete="name" className="input min-h-11" />
      </div>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <SubmitButton pending={pending} pendingLabel={t("card.joining")} className="btn min-h-11">
        {t("card.join")}
      </SubmitButton>
    </form>
  );
}
