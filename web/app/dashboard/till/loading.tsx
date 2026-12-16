// Same shape as the till, so the page doesn't jump when it arrives.
export default function TillLoading() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading the till">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Record an order</h1>
        <div className="skeleton h-4 w-96 max-w-full" />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="card flex flex-col gap-5">
          <div className="skeleton h-10" />
          <div className="skeleton h-32" />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="skeleton h-10" />
            <div className="skeleton h-10" />
          </div>
          <div className="skeleton h-10 w-2/3" />
          <div className="skeleton h-12" />
        </div>
        <div className="card flex flex-col gap-4">
          <div className="skeleton h-5 w-28" />
          <div className="skeleton h-24" />
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton h-4 w-1/2" />
        </div>
      </div>
    </div>
  );
}
