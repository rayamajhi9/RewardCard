"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";

const KEY = "rc_seen_offers";

function seen(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

// Shows a live pop-up offer once per device; closing it remembers the offer.
export default function OfferPopup({ id, title, body }: { id: string; title: string; body: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => {
    if (!seen().includes(id)) ref.current?.showModal();
  }, [id]);
  const close = () => {
    localStorage.setItem(KEY, JSON.stringify([...seen().slice(-49), id]));
    ref.current?.close();
  };
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-labelledby="offer-popup-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-[var(--radius-art)] bg-surface p-0 text-ink shadow-[var(--shadow-float)] backdrop:bg-ink/45"
    >
      <div aria-hidden className="h-2 bg-points" />
      <div className="flex flex-col gap-2 p-6">
        <p className="text-sm font-medium text-points-ink">{t("offer.new")}</p>
        <h2 id="offer-popup-title" className="text-xl font-semibold">
          {title}
        </h2>
        {body && <p className="text-sm whitespace-pre-line text-muted">{body}</p>}
        <button className="btn mt-4 min-h-11 w-full" onClick={close} autoFocus>
          {t("offer.gotIt")}
        </button>
      </div>
    </dialog>
  );
}
