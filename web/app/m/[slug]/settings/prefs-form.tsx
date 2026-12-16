"use client";

import { useActionState } from "react";
import { savePrefs } from "../actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

export default function PrefsForm({
  slug,
  name,
  marketing,
  leaderboard,
}: {
  slug: string;
  name: string;
  marketing: boolean;
  leaderboard: boolean;
}) {
  const [message, action, pending] = useActionState(savePrefs, null);
  const t = useT();
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <div>
        <label className="label" htmlFor="pref-name">
          {t("common.yourName")}
        </label>
        <input
          id="pref-name"
          name="name"
          required
          maxLength={80}
          defaultValue={name}
          autoComplete="name"
          className="input min-h-11"
        />
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="label">{t("settings.privacy")}</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="marketing" defaultChecked={marketing} className="check mt-0.5" />
          <span>{t("settings.marketing")}</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="leaderboard" defaultChecked={leaderboard} className="check mt-0.5" />
          <span>
            {t("settings.leaderboard")}
            <span className="block text-xs text-subtle">{t("settings.leaderboardNote")}</span>
          </span>
        </label>
      </fieldset>
      {message && (
        <FormMessage tone={message === "Saved." ? "success" : "error"}>
          {message === "Saved." ? t("settings.saved") : message}
        </FormMessage>
      )}
      <SubmitButton pending={pending} pendingLabel={t("common.saving")} className="btn min-h-11">
        {t("settings.save")}
      </SubmitButton>
    </form>
  );
}
