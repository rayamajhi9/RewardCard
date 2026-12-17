// A member's card code: 8 characters from A-Z and 2-9 without I, O, 0 or 1.

// typed, scanned or read out ("abcd-efgh", "ABCD EFGH") -> "ABCDEFGH", or null if it isn't one
export function parseCardCode(text: string) {
  const c = text.toUpperCase().replace(/[\s-]/g, "");
  return /^[A-HJ-NP-Z2-9]{8}$/.test(c) ? c : null;
}

// "ABCDEFGH" -> "ABCD EFGH", easier to read out at the till
export function formatCardCode(code: string) {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}
