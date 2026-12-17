"use client";

import { Printer } from "lucide-react";

export default function PrintButton() {
  return (
    <button type="button" className="btn btn-sm" onClick={() => window.print()}>
      <Printer aria-hidden size={16} /> Print
    </button>
  );
}
