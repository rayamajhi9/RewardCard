"use client";

import { useActionState } from "react";
import { savePrefs } from "../actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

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
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <div>
        <label className="label" htmlFor="pref-name">
          Your name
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
        <legend className="label">Privacy</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="marketing" defaultChecked={marketing} className="check mt-0.5" />
          <span>Send me news and offers by email</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="leaderboard" defaultChecked={leaderboard} className="check mt-0.5" />
          <span>
            Show me on the top members list
            <span className="block text-xs text-subtle">First name and initial only.</span>
          </span>
        </label>
      </fieldset>
      {message && (
        <FormMessage tone={message === "Saved." ? "success" : "error"}>
          {message === "Saved." ? "Settings saved." : message}
        </FormMessage>
      )}
      <SubmitButton pending={pending} pendingLabel="Saving…" className="btn min-h-11">
        Save settings
      </SubmitButton>
    </form>
  );
}
