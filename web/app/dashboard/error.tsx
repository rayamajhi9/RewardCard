"use client";

import { AlertTriangle, RotateCw } from "lucide-react";

// Shown when a dashboard page fails to load, instead of a blank screen.
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="panel mx-auto mt-6 flex max-w-lg flex-col items-center gap-3 px-6 py-10 text-center" role="alert">
      <span className="grid size-11 place-items-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle aria-hidden size={22} />
      </span>
      <h1 className="text-lg font-semibold">This page didn&apos;t load</h1>
      <p className="text-sm text-muted">
        The connection to the database failed or the request was refused. Check your connection, then try again. If it keeps
        happening, sign out and back in.
      </p>
      {error.digest && <p className="text-xs text-subtle">Reference {error.digest}</p>}
      <button type="button" className="btn mt-2" onClick={reset}>
        <RotateCw aria-hidden size={16} /> Try again
      </button>
    </div>
  );
}
