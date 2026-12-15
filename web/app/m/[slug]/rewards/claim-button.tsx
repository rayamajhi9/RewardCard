"use client";

import { useActionState } from "react";
import { claimReward } from "../actions";

export default function ClaimButton({ slug, reward, name, cost }: { slug: string; reward: string; name: string; cost: string }) {
  const [error, action, pending] = useActionState(claimReward, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Use ${cost} points for ${name}?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="reward" value={reward} />
      <button className="btn w-full" disabled={pending}>
        {pending ? "Claiming…" : "Claim"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
