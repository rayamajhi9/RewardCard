"use client";

export default function PrintButton() {
  return (
    <button className="btn-quiet" onClick={() => window.print()}>
      Print / save PDF
    </button>
  );
}
