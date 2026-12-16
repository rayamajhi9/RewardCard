// The member's card: the one place the brand speaks loudly. Carbon-blue face,
// marigold points, and a perforated stub that says what the points are worth.
export function LoyaltyCard({
  shop,
  holder,
  points,
  worth,
  rate,
  footer,
  progress,
  labels = { points: "Points", progress: "Progress to your next milestone", worth: "Worth about {amount} off" },
}: {
  shop: string;
  holder?: string;
  points: string;
  worth: string;
  rate: string;
  footer?: string;
  progress?: { label: string; pct: number };
  // translated text; worth keeps an {amount} placeholder for the highlighted figure
  labels?: { points: string; progress: string; worth: string };
}) {
  const [worthBefore, worthAfter = ""] = labels.worth.split("{amount}");
  return (
    <div className="relative overflow-hidden rounded-[var(--radius-art)] bg-accent text-on-accent shadow-[0_10px_30px_-12px_rgb(43_57_144/0.55)]">
      {/* faint garland of marigold dots along the top edge */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-2 opacity-90"
        style={{
          backgroundImage: "radial-gradient(circle, var(--color-points) 3px, transparent 3.5px)",
          backgroundSize: "14px 8px",
          backgroundPosition: "0 -2px",
        }}
      />
      <div className="flex flex-col gap-4 px-5 pt-6 pb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{shop}</p>
            {holder && <p className="truncate text-xs text-[#c9cdf0]">{holder}</p>}
          </div>
        </div>
        <div>
          <p className="text-xs text-[#c9cdf0]">{labels.points}</p>
          <p className="figure text-[64px] leading-[0.95] text-points">{points}</p>
        </div>
        {progress && (
          <div className="flex flex-col gap-1.5">
            <div
              role="progressbar"
              aria-label={labels.progress}
              aria-valuenow={Math.round(progress.pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 overflow-hidden rounded-full bg-white/15"
            >
              <div className="h-full rounded-full bg-points" style={{ width: `${Math.max(0, Math.min(100, progress.pct))}%` }} />
            </div>
            <p className="text-xs text-[#c9cdf0]">{progress.label}</p>
          </div>
        )}
      </div>
      <div className="stub-notch flex items-center justify-between gap-3 border-t border-dashed border-white/30 bg-accent-hover px-5 py-3 [--stub-bg:var(--color-bg)]">
        <p className="text-sm">
          {worthBefore}
          <span className="font-semibold text-points">{worth}</span>
          {worthAfter}
        </p>
        <p className="text-xs text-[#c9cdf0]">{rate}</p>
      </div>
      {footer && <p className="bg-accent-hover px-5 pb-3 text-xs text-[#c9cdf0]">{footer}</p>}
    </div>
  );
}
