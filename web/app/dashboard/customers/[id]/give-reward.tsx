"use client";

import { useActionState, useState } from "react";
import { giveReward } from "../actions";

export default function GiveReward({
  membership,
  reward,
  name,
  cost,
}: {
  membership: string;
  reward: string;
  name: string;
  cost: string;
}) {
  const [result, action, pending] = useActionState(giveReward, null);
  const [asking, setAsking] = useState(false);
  return (
    <form action={action} onSubmit={() => setAsking(false)} className="flex flex-col items-end gap-1">
      <input type="hidden" name="membership" value={membership} />
      <input type="hidden" name="reward" value={reward} />
      {asking ? (
        <div className="flex items-center gap-2">
          <span className="text-sm">
            Use {cost} pts for {name}?
          </span>
          <button className="btn">Yes</button>
          <button type="button" className="btn-quiet" onClick={() => setAsking(false)}>
            No
          </button>
        </div>
      ) : (
        <button type="button" className="btn" disabled={pending} onClick={() => setAsking(true)}>
          {pending ? "Claiming…" : "Claim for customer"}
        </button>
      )}
      {result?.error && (
        <p role="alert" className="text-sm text-red-700">
          {result.error}
        </p>
      )}
      {result?.code && !pending && (
        <p role="status" className="text-sm text-emerald-800">
          Voucher code <span className="font-mono font-semibold tracking-widest">{result.code}</span>
        </p>
      )}
    </form>
  );
}
