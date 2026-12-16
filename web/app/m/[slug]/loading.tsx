"use client";

import { useT } from "@/lib/i18n/client";

// Member pages: a card-shaped placeholder while the points load.
export default function MemberLoading() {
  const t = useT();
  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 px-5 pt-20" role="status" aria-label={t("card.loading")}>
      <div className="skeleton h-6 w-48" />
      <div className="skeleton h-60 rounded-[var(--radius-art)]" />
      <div className="skeleton h-40" />
    </div>
  );
}
