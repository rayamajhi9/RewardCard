"use client";

import { useActionState } from "react";
import { savePrefs } from "../actions";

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
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <div>
        <label className="label" htmlFor="pref-name">
          Your name
        </label>
        <input id="pref-name" name="name" required maxLength={80} defaultValue={name} autoComplete="name" className="input" />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="marketing" defaultChecked={marketing} className="mt-1" />
        <span>Send me news and offers by email</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="leaderboard" defaultChecked={leaderboard} className="mt-1" />
        <span>Show me on the top members list (first name and initial only)</span>
      </label>
      <button className="btn" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      {message && (
        <p role="status" className={`text-sm ${message === "Saved." ? "text-emerald-700" : "text-red-700"}`}>
          {message}
        </p>
      )}
    </form>
  );
}
