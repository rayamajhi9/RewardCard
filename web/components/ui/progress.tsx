const TONES = {
  points: "bg-points",
  accent: "bg-accent",
  warning: "bg-warning",
  danger: "bg-danger",
} as const;

export function Progress({ value, label, tone = "points" }: { value: number; label: string; tone?: keyof typeof TONES }) {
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
      <div className={`h-full rounded-full ${TONES[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
