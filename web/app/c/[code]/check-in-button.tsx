"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CheckCircle2 } from "lucide-react";
import { checkIn } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";

export default function CheckInButton({ code, slug }: { code: string; slug: string }) {
  const [result, action, pending] = useActionState(checkIn, null);
  const t = useT();
  if (result && !result.error) {
    return (
      <div className="flex w-full flex-col items-center gap-3" role="status">
        <CheckCircle2 aria-hidden size={40} className="text-success" />
        <p className="font-semibold">
          {result.already
            ? t("checkin.already")
            : result.points
              ? t("checkin.donePoints", { points: result.points })
              : t("checkin.done")}
        </p>
        <Link className="btn min-h-11 w-full" href={`/m/${slug}`}>
          {t("checkin.openCard")}
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="flex w-full flex-col gap-3">
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="slug" value={slug} />
      {result?.error && <FormMessage tone="error">{result.error}</FormMessage>}
      <SubmitButton pending={pending} pendingLabel={t("checkin.checking")} className="btn min-h-11 w-full">
        {t("checkin.button")}
      </SubmitButton>
    </form>
  );
}
