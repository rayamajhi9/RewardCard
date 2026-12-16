"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";

type Tone = "success" | "error";
type Toast = { id: number; tone: Tone; text: string };
type Push = (text: string, tone?: Tone) => void;

const ToastContext = createContext<Push>(() => {});

// Short confirmations for actions that change data without leaving the page.
// Announced politely to screen readers; errors stay until dismissed.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback<Push>((text, tone = "success") => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, tone, text }]);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:left-auto lg:right-6 lg:items-end"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  useEffect(() => {
    if (toast.tone === "error") return;
    const t = setTimeout(onDismiss, 4000);
    return () => clearTimeout(t);
  }, [toast.tone, onDismiss]);
  const Icon = toast.tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      className="toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-[var(--radius-panel)] bg-ink px-4 py-3 text-sm text-white shadow-[var(--shadow-float)]"
    >
      <Icon aria-hidden size={18} className={`mt-px shrink-0 ${toast.tone === "error" ? "text-[#ff9b8f]" : "text-points"}`} />
      <p className="min-w-0 flex-1">{toast.text}</p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-m-1 rounded p-1 text-white/70 hover:text-white">
        <X aria-hidden size={16} />
      </button>
    </div>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
