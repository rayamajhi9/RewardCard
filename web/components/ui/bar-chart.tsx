// Daily bars with a readable table behind them for screen readers.
// Server-rendered: no chart library, no client JavaScript.
export type Bar = { key: string; label: string; short: string; value: number; display: string };

export function BarChart({ bars, caption, emptyText }: { bars: Bar[]; caption: string; emptyText: string }) {
  const max = Math.max(...bars.map((b) => b.value), 0);
  if (max === 0) return <p className="px-4 py-10 text-center text-sm text-muted sm:px-5">{emptyText}</p>;
  // label every bar on wide screens, every other one on phones
  return (
    <figure className="px-4 pt-4 pb-3 sm:px-5">
      <div aria-hidden className="flex h-40 items-end gap-1 border-b border-line sm:gap-1.5">
        {bars.map((b) => (
          <div key={b.key} className="group relative flex h-full flex-1 flex-col justify-end">
            <div
              className="min-h-[2px] rounded-t-[3px] bg-accent/85 transition-colors group-hover:bg-accent"
              style={{ height: `${(b.value / max) * 100}%` }}
            />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block">
              {b.label}: {b.display}
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-1 text-[11px] text-subtle sm:gap-1.5">
        {bars.map((b, i) => (
          <span key={b.key} className={`flex-1 text-center tabular-nums ${i % 2 ? "max-sm:invisible" : ""}`}>
            {b.short}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">{caption}</figcaption>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {bars.map((b) => (
            <tr key={b.key}>
              <th scope="row">{b.label}</th>
              <td>{b.display}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
