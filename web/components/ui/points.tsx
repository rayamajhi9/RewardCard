// Points always read the same way: marigold dot, figure, "pts".
export function Points({ value, className = "", signed }: { value: string; className?: string; signed?: boolean }) {
  return (
    <span className={`inline-flex items-baseline gap-1 tabular-nums ${className}`}>
      {!signed && (
        <span
          aria-hidden
          className="size-2 shrink-0 translate-y-[-1px] self-center rounded-full bg-points ring-1 ring-points-ink/30"
        />
      )}
      {value}
      <span className="text-[0.85em] font-normal text-subtle">pts</span>
    </span>
  );
}
