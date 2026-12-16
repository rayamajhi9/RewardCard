"use client";

import { useActionState, useState } from "react";
import { claimReward } from "../actions";

// Confirms on the page rather than with window.confirm, which some browsers
// and in-app web views block without showing anything.
export default function ClaimButton({ slug, reward, name, cost }: { slug: string; reward: string; name: string; cost: string }) {
  const [result, action, pending] = useActionState(claimReward, null);
  const [asking, setAsking] = useState(false);
  return (
    <form action={action} onSubmit={() => setAsking(false)}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="reward" value={reward} />
      {asking ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            Use {cost} points for {name}?
          </p>
          <div className="flex gap-2">
            <button className="btn flex-1">Yes, claim</button>
            <button type="button" className="btn-quiet flex-1" onClick={() => setAsking(false)}>
              Not now
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn w-full" disabled={pending} onClick={() => setAsking(true)}>
          {pending ? "Claiming…" : "Claim"}
        </button>
      )}
      {result?.error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {result.error}
        </p>
      )}
      {result?.code && !pending && (
        <p role="status" className="mt-2 text-sm text-emerald-800">
          Claimed. Your voucher code is <span className="font-mono font-semibold tracking-widest">{result.code}</span>. It
          is also under My vouchers.
        </p>
      )}
    </form>
  );
}
