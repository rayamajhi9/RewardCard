"use client";

import { RotateCw } from "lucide-react";
import { useT } from "@/lib/i18n/client";

export default function MemberError({ reset }: { error: Error; reset: () => void }) {
  const t = useT();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-5 py-20 text-center" role="alert">
      <h1 className="text-lg font-semibold">{t("card.errorTitle")}</h1>
      <p className="text-sm text-muted">{t("card.errorBody")}</p>
      <button type="button" className="btn mt-2" onClick={reset}>
        <RotateCw aria-hidden size={16} /> {t("card.tryAgain")}
      </button>
    </div>
  );
}
