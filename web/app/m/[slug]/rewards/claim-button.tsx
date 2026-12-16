"use client";

import { useActionState, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { claimReward } from "../actions";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

// Confirms in an on-page dialog rather than window.confirm, which some
// browsers and in-app web views block without showing anything.
export default function ClaimButton({ slug, reward, name, cost }: { slug: string; reward: string; name: string; cost: string }) {
  const [result, action, pending] = useActionState(claimReward, null);
  const [asking, setAsking] = useState(false);
  const titleId = useId();
  const t = useT();
  const [doneBefore, doneAfter = ""] = t("claim.done").split("{code}");
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="btn min-h-11 w-full" disabled={pending} onClick={() => setAsking(true)}>
        {pending && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
        {pending ? t("claim.claiming") : t("claim.button", { cost })}
      </button>
      {result?.error && <FormMessage tone="error">{result.error}</FormMessage>}
      {result?.code && !pending && (
        <FormMessage tone="success">
          {doneBefore}
          <span className="font-mono font-semibold tracking-widest">{result.code}</span>
          {doneAfter}
        </FormMessage>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} title={t("claim.confirmTitle", { reward: name })} labelledBy={titleId}>
        <p className="text-sm text-muted">{t("claim.confirmBody", { cost })}</p>
        <form action={action} onSubmit={() => setAsking(false)} className="flex flex-col gap-2">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="reward" value={reward} />
          <button className="btn min-h-11" autoFocus>
            {t("claim.yes")}
          </button>
          <button type="button" className="btn-quiet min-h-11" onClick={() => setAsking(false)}>
            {t("claim.notNow")}
          </button>
        </form>
      </Dialog>
    </div>
  );
}
