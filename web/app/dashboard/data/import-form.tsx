"use client";

import { useActionState, useState } from "react";
import { Upload } from "lucide-react";
import { importOrders } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

export default function ImportForm() {
  const [result, action, pending] = useActionState(importOrders, null);
  const [file, setFile] = useState<string | null>(null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label
        htmlFor="import-file"
        className="flex cursor-pointer flex-col items-center gap-1 rounded-[var(--radius-panel)] border border-dashed border-line-input px-4 py-6 text-center hover:bg-surface-muted focus-within:outline-2 focus-within:outline-accent"
      >
        <Upload aria-hidden size={20} className="text-subtle" />
        <span className="text-sm font-medium">{file ?? "Choose a CSV file"}</span>
        <span className="text-xs text-subtle">{file ? "Choose a different file" : "Exported from your POS or spreadsheet"}</span>
        <input
          id="import-file"
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)}
        />
      </label>
      <SubmitButton pending={pending} pendingLabel="Importing…" className="btn self-start">
        Import orders
      </SubmitButton>
      {result && "error" in result && <FormMessage tone="error">{result.error}</FormMessage>}
      {result && "imported" in result && (
        <div className="flex flex-col gap-2">
          <FormMessage tone="success">
            Imported {result.imported} {result.imported === 1 ? "order" : "orders"}
            {result.skipped ? `, skipped ${result.skipped} already recorded` : ""}.
          </FormMessage>
          {result.errors.length > 0 && (
            <div className="notice notice-danger flex-col">
              <p className="font-medium">
                {result.errors.length} {result.errors.length === 1 ? "row wasn't" : "rows weren't"} imported:
              </p>
              <ul className="list-disc pl-5">
                {result.errors.slice(0, 50).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
