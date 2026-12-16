"use client";

import { useActionState, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { claimReward } from "../actions";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-message";

// Confirms in an on-page dialog rather than window.confirm, which some
// browsers and in-app web views block without showing anything.
export default function ClaimButton({ slug, reward, name, cost }: { slug: string; reward: string; name: string; cost: string }) {
  const [result, action, pending] = useActionState(claimReward, null);
  const [asking, setAsking] = useState(false);
  const titleId = useId();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="btn min-h-11 w-full" disabled={pending} onClick={() => setAsking(true)}>
        {pending && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
        {pending ? "Claiming…" : `Claim for ${cost} pts`}
      </button>
      {result?.error && <FormMessage tone="error">{result.error}</FormMessage>}
      {result?.code && !pending && (
        <FormMessage tone="success">
          Claimed. Your code is <span className="font-mono font-semibold tracking-widest">{result.code}</span>, also under My
          vouchers.
        </FormMessage>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} title={`Claim ${name}?`} labelledBy={titleId}>
        <p className="text-sm text-muted">This uses {cost} points now. You&apos;ll get a code to show at the counter.</p>
        <form action={action} onSubmit={() => setAsking(false)} className="flex flex-col gap-2">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="reward" value={reward} />
          <button className="btn min-h-11" autoFocus>
            Yes, claim it
          </button>
          <button type="button" className="btn-quiet min-h-11" onClick={() => setAsking(false)}>
            Not now
          </button>
        </form>
      </Dialog>
    </div>
  );
}
