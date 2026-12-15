"use client";

import { useActionState } from "react";
import { importOrders } from "./actions";

export default function ImportForm() {
  const [result, action, pending] = useActionState(importOrders, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" />
      <button className="btn self-start" disabled={pending}>
        {pending ? "Importing…" : "Import orders CSV"}
      </button>
      {result && "error" in result && <p className="text-sm text-red-700">{result.error}</p>}
      {result && "imported" in result && (
        <div className="text-sm">
          <p className="text-emerald-800">
            Imported {result.imported} orders{result.skipped ? `, skipped ${result.skipped} already recorded` : ""}.
          </p>
          {result.errors.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-red-700">
              {result.errors.slice(0, 50).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}
