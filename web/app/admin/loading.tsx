export default function AdminLoading() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading">
      <div className="skeleton h-8 w-56" />
      <div className="skeleton h-12" />
      <div className="skeleton h-72" />
    </div>
  );
}
