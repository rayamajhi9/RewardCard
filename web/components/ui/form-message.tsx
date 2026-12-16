import { AlertCircle, CheckCircle2 } from "lucide-react";

// Inline result under a form. Errors are announced as alerts.
export function FormMessage({ tone, children }: { tone: "error" | "success"; children: React.ReactNode }) {
  if (!children) return null;
  const Icon = tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`notice ${tone === "error" ? "notice-danger" : "notice-success"}`}>
      <Icon aria-hidden size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
