// Same shape as the till, so the page doesn't jump when it arrives.
export default function TillLoading() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-label="Loading the till">
      <div className="flex flex-col gap-2">
        <h1 className="page-title">Record an order</h1>
        <div className="skeleton h-4 w-96 max-w-full" />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="panel panel-pad flex flex-col gap-3">
            <div className="skeleton h-4 w-20" />
            <div className="skeleton h-10" />
            <div className="skeleton h-28" />
          </div>
          <div className="panel panel-pad flex flex-col gap-3">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton h-14" />
          </div>
        </div>
        <div className="panel panel-pad flex flex-col gap-4">
          <div className="skeleton h-5 w-36" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="skeleton h-24" />
            <div className="skeleton h-24" />
            <div className="skeleton h-24" />
          </div>
          <div className="skeleton h-11" />
        </div>
      </div>
      <div className="skeleton h-24" />
    </div>
  );
}
