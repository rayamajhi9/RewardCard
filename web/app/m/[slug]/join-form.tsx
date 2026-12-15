"use client";

import { useActionState } from "react";
import { joinProgram } from "./actions";

export default function JoinForm({ slug, name }: { slug: string; name: string }) {
  const [error, action, pending] = useActionState(joinProgram, null);
  return (
    <form action={action} className="mt-4 flex flex-col gap-3 text-left">
      <input type="hidden" name="slug" value={slug} />
      <div>
        <label className="label" htmlFor="name">
          Your name
        </label>
        <input id="name" name="name" required defaultValue={name} autoComplete="name" className="input" />
      </div>
      <button className="btn" disabled={pending}>
        {pending ? "Joining…" : "Join"}
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
