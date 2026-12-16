export function Progress({ value, label, tone = "points" }: { value: number; label: string; tone?: "points" | "accent" }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 w-full overflow-hidden rounded-full bg-line"
    >
      <div className={`h-full rounded-full ${tone === "points" ? "bg-points" : "bg-accent"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
