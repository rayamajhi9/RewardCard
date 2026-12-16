// A dashboard figure: label above, number below in receipt figures.
export function Stat({
  label,
  value,
  note,
  tone = "ink",
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "ink" | "points";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3.5 sm:px-5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`figure truncate text-[28px] leading-tight ${tone === "points" ? "text-points-ink" : "text-ink"}`}>
        {value}
      </dd>
      {note && <dd className="text-xs text-subtle">{note}</dd>}
    </div>
  );
}

// A row of stats sharing one panel, split by rules rather than separate cards.
export function StatGroup({ children, cols = 4 }: { children: React.ReactNode; cols?: 2 | 3 | 4 | 5 }) {
  const grid = {
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-3",
    4: "sm:grid-cols-2 xl:grid-cols-4",
    5: "sm:grid-cols-3 xl:grid-cols-5",
  }[cols];
  return (
    <dl
      className={`panel grid grid-cols-2 divide-line overflow-hidden [&>*]:border-line max-sm:[&>*:nth-child(odd)]:border-r max-sm:[&>*:nth-child(n+3)]:border-t sm:divide-x ${grid}`}
    >
      {children}
    </dl>
  );
}
