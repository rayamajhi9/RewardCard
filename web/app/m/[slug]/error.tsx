"use client";

import { RotateCw } from "lucide-react";

export default function MemberError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-5 py-20 text-center" role="alert">
      <h1 className="text-lg font-semibold">Your card didn&apos;t load</h1>
      <p className="text-sm text-muted">Check your internet connection, then try again.</p>
      <button type="button" className="btn mt-2" onClick={reset}>
        <RotateCw aria-hidden size={16} /> Try again
      </button>
    </div>
  );
}
