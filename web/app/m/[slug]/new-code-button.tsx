"use client";

import { useActionState } from "react";
import { newCardCode } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

export default function NewCodeButton({ slug }: { slug: string }) {
  const [error, action, pending] = useActionState(newCardCode, null);
  const t = useT();
  return (
    <form action={action} className="mt-1 flex flex-col items-start gap-2">
      <input type="hidden" name="slug" value={slug} />
      <SubmitButton pending={pending} pendingLabel={t("card.codeNewPending")} className="btn-quiet -ml-2 text-sm">
        {t("card.codeNew")}
      </SubmitButton>
      {error && <FormMessage tone="error">{error}</FormMessage>}
    </form>
  );
}
