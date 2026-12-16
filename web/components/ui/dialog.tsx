"use client";

import { useEffect, useRef } from "react";

// Native <dialog>: focus trap, Escape and the backdrop come from the browser.
export function Dialog({
  open,
  onClose,
  title,
  children,
  labelledBy = "dialog-title",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby={labelledBy}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-[var(--radius-panel)] bg-surface p-0 text-ink shadow-[var(--shadow-float)] backdrop:bg-ink/45"
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id={labelledBy} className="text-lg font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
