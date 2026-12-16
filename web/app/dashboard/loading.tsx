// Shown the moment a dashboard link is pressed, while the server fetches the page.
export default function DashboardLoading() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton h-8 w-56" />
        <div className="skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="skeleton h-24" />
      <div className="skeleton h-72" />
    </div>
  );
}
