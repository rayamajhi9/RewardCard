"use client";

import { useEffect, useId, useRef, useState } from "react";

// A small dropdown: opens on click, closes on Escape, outside click or choosing.
// Arrow keys move between items.
export function Menu({
  trigger,
  triggerClassName,
  label,
  children,
  align = "start",
  side = "bottom",
}: {
  trigger: React.ReactNode;
  triggerClassName: string;
  label: string;
  children: React.ReactNode;
  align?: "start" | "end";
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const first = root.current?.querySelector<HTMLElement>("[role=menuitem]");
    first?.focus();
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        className={triggerClassName}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={label}
          // Close after the click has finished: closing straight away unmounts a
          // form item (such as Sign out) before the browser submits it.
          onClick={(e) => (e.target as HTMLElement).closest("[role=menuitem]") && setTimeout(() => setOpen(false))}
          className={`absolute z-50 min-w-52 rounded-[var(--radius-panel)] border border-line bg-surface p-1 shadow-[var(--shadow-float)] ${
            align === "end" ? "right-0" : "left-0"
          } ${side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-sm text-ink hover:bg-surface-muted focus:bg-surface-muted focus:outline-none";
