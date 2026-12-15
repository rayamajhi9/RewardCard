"use client";

import { useEffect, useRef } from "react";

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
      className="m-auto w-[min(24rem,90vw)] rounded-2xl p-6 backdrop:bg-black/40"
    >
      <p className="label">Offer</p>
      <h2 id="offer-popup-title" className="text-xl font-semibold">
        {title}
      </h2>
      {body && <p className="mt-2 whitespace-pre-line text-sm text-stone-600">{body}</p>}
      <button className="btn mt-5 w-full" onClick={close} autoFocus>
        Got it
      </button>
    </dialog>
  );
}
