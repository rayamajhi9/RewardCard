"use client";

import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteAccount } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

export default function DeleteAccount() {
  const t = useT();
  const [state, action, pending] = useActionState(deleteAccount, null);
  const [word, setWord] = useState("");

  return (
    <form action={action} className="flex flex-col gap-2">
      <p className="text-sm text-muted">{t("account.deleteBody")}</p>
      <label className="label" htmlFor="confirm-delete">
        {t("account.deleteType")}
      </label>
      <input
        id="confirm-delete"
        name="confirm"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={word}
        onChange={(e) => setWord(e.target.value)}
        className="input min-h-11"
        translate="no"
      />
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <SubmitButton
        pending={pending}
        pendingLabel={t("account.deleting")}
        className="btn btn-danger min-h-11 self-start"
      >
        <Trash2 aria-hidden size={16} /> {t("account.delete")}
      </SubmitButton>
      {word.trim() !== "DELETE" && word !== "" && <p className="text-xs text-subtle">{t("account.deleteHint")}</p>}
    </form>
  );
}
