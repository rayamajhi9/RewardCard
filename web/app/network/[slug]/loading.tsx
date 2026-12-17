export default function Loading() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6" aria-busy="true" aria-label="Loading the network">
      <div className="h-8 w-56 animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
      {[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-[var(--radius-panel)] bg-surface-muted motion-reduce:animate-none" />)}
    </div>
  );
}
