"use client";

import { Printer } from "lucide-react";

export default function PrintButton() {
  return (
    <button type="button" className="btn-quiet" onClick={() => window.print()}>
      <Printer aria-hidden size={16} /> Print or save PDF
    </button>
  );
}
