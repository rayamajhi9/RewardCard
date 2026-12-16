// Card branding helpers: the shop's colour replaces the accent on its customer pages.

export const DEFAULT_ACCENT = "#2b3990";

// WCAG relative luminance and contrast ratio for #rrggbb colours.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// White button text and accent-coloured links on white both need 4.5:1.
export function brandColorProblem(hex: string): string | null {
  if (!/^#[0-9a-f]{6}$/.test(hex)) return "Use a colour code like #2b3990.";
  const ratio = contrast(hex, "#ffffff");
  return ratio < 4.5
    ? `That colour is too light to read white text on (contrast ${ratio.toFixed(1)}:1, needs 4.5:1). Pick a darker shade.`
    : null;
}

// CSS variables that re-colour the accent role for one shop's pages.
export function brandStyle(hex: string | null | undefined): React.CSSProperties | undefined {
  if (!hex || brandColorProblem(hex)) return undefined;
  return {
    "--color-accent": hex,
    "--color-accent-hover": `color-mix(in srgb, ${hex} 82%, black)`,
    "--color-accent-soft": `color-mix(in srgb, ${hex} 10%, white)`,
  } as React.CSSProperties;
}

// Countries offered at setup. More can be added; the code is ISO 3166-1 alpha-2.
export const COUNTRIES = [
  "NP", "IN", "BD", "BT", "LK", "PK", "AE", "QA", "SA", "KW", "OM", "BH", "MY", "SG", "TH", "JP", "KR", "HK",
  "AU", "NZ", "GB", "IE", "US", "CA", "DE", "FR", "NL", "PT", "ES", "IT",
] as const;

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
