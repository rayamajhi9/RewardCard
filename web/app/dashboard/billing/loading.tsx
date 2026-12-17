// Same shape as the Billing page, so it doesn't jump when it arrives.
export default function BillingLoading() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading billing">
      <div className="flex flex-col gap-2">
        <h1 className="page-title">Billing</h1>
        <div className="skeleton h-4 w-72 max-w-full" />
      </div>
      <div className="panel panel-pad flex flex-col gap-4">
        <div className="skeleton h-5 w-32" />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="skeleton h-8" />
          <div className="skeleton h-8" />
          <div className="skeleton h-8" />
          <div className="skeleton h-8" />
        </div>
      </div>
      <div className="panel panel-pad flex flex-col gap-4">
        <div className="skeleton h-10 w-full max-w-md" />
        <div className="grid gap-4 md:grid-cols-3">
          <div className="skeleton h-72" />
          <div className="skeleton h-72" />
          <div className="skeleton h-72" />
        </div>
      </div>
      <div className="skeleton h-32" />
    </div>
  );
}
