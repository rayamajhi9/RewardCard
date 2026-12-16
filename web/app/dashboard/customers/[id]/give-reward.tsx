"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { giveReward } from "../actions";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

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
  const toast = useToast();
  const titleId = useId();
  const shown = useRef<typeof result>(null);

  useEffect(() => {
    if (!result || shown.current === result) return;
    shown.current = result;
    if (result.code) toast(`Claimed ${name}. Voucher code ${result.code}.`);
  }, [result, name, toast]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" className="btn btn-sm" disabled={pending} onClick={() => setAsking(true)}>
        {pending && <Loader2 aria-hidden size={14} className="animate-spin motion-reduce:animate-none" />}
        {pending ? "Claiming…" : "Claim for customer"}
      </button>
      {result?.error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {result.error}
        </p>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} title={`Claim ${name}?`} labelledBy={titleId}>
        <p className="text-sm text-muted">
          This takes {cost} points from the customer now and makes a voucher they can use today or later.
        </p>
        <form
          action={action}
          onSubmit={() => setAsking(false)}
          className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
        >
          <input type="hidden" name="membership" value={membership} />
          <input type="hidden" name="reward" value={reward} />
          <button type="button" className="btn-quiet" onClick={() => setAsking(false)}>
            Not now
          </button>
          <button className="btn" autoFocus>
            Use {cost} pts
          </button>
        </form>
      </Dialog>
    </div>
  );
}
