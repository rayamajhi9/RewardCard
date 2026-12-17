export default function Loading() {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-3 px-5 py-6" aria-busy="true" aria-label="Loading your account">
      <div className="h-8 w-40 animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-[var(--radius-panel)] bg-surface-muted motion-reduce:animate-none" />
      ))}
    </div>
  );
}
