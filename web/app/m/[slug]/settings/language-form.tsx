"use client";

import { useActionState } from "react";
import { setLanguage } from "../actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { LANGUAGES, LANGUAGE_NAMES } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";

// The customer's language for these pages. Saved on their account and in a
// cookie, so the sign-in page follows it too.
export default function LanguageForm({ slug, current }: { slug: string; current: string }) {
  const [message, action, pending] = useActionState(setLanguage, null);
  const t = useT();
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <fieldset className="flex flex-col gap-2">
        <legend className="label">{t("settings.language")}</legend>
        {LANGUAGES.map((l) => (
          <label key={l} className="flex items-center gap-3 text-sm" lang={l}>
            <input type="radio" name="lang" value={l} defaultChecked={l === current} className="check" />
            {LANGUAGE_NAMES[l] ?? l}
          </label>
        ))}
        <p className="text-xs text-subtle">{t("settings.languageNote")}</p>
      </fieldset>
      {message && (
        <FormMessage tone={message === "ok" ? "success" : "error"}>
          {message === "ok" ? t("settings.languageSaved") : message}
        </FormMessage>
      )}
      <SubmitButton pending={pending} pendingLabel={t("common.saving")} className="btn-quiet min-h-11 self-start">
        {t("settings.save")}
      </SubmitButton>
    </form>
  );
}
