"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

// Submit button that shows its own pending state inside any <form action>.
export function SubmitButton({
  children,
  pendingLabel,
  className = "btn",
  pending: forced,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  pending?: boolean;
}) {
  const status = useFormStatus();
  const pending = forced ?? status.pending;
  return (
    <button className={className} disabled={pending} aria-disabled={pending}>
      {pending && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
