import type { LucideIcon } from "lucide-react";

// What an empty list says: what will appear here, and the next step to take.
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  compact,
}: {
  icon?: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center gap-2 text-center ${compact ? "px-4 py-6" : "px-6 py-12"}`}>
      {Icon && (
        <span className="mb-1 grid size-10 place-items-center rounded-full bg-surface-muted text-subtle ring-1 ring-line">
          <Icon aria-hidden size={20} />
        </span>
      )}
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
