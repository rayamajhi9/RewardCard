// Small typed translation layer for the customer pages and sign-in.
// Staff pages stay English (Phase 3 plan, question 5).
import { en, type Message } from "./en";
import { ne } from "./ne";

export type MessageKey = keyof typeof en;
export type Dictionary = Record<MessageKey, Message>;

// Languages a customer can pick. A language is listed only once its
// dictionary is complete; the type below makes a missing key a build error.
export const DICTIONARIES = { en, ne } satisfies Record<string, Dictionary>;
export type Lang = keyof typeof DICTIONARIES;
export const LANGUAGES = Object.keys(DICTIONARIES) as Lang[];
export const DEFAULT_LANG: Lang = "en";

// Shown in the language switch, each in its own language.
export const LANGUAGE_NAMES: Record<string, string> = { en: "English", ne: "नेपाली" };

// Dates and numbers keep Latin digits in every language (plan, question 3).
const LOCALES: Record<string, string> = { en: "en-GB", ne: "ne-NP-u-nu-latn" };

export const LANG_COOKIE = "rc-lang";

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGUAGES as string[]).includes(value);
}

export function localeOf(lang: Lang): string {
  return LOCALES[lang] ?? "en-GB";
}

// First language from an Accept-Language header that we have, by q weight.
export function fromAcceptLanguage(header: string | null | undefined): Lang | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { base: tag.trim().toLowerCase().split("-")[0], q: q ? Number(q.slice(2)) : 1, i };
    })
    .filter((x) => x.base && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return ranked.map((x) => x.base).find(isLang) ?? null;
}

// The customer's own choice, then the browser, then the shop's default.
export function pickLanguage(opts: {
  customer?: string | null;
  cookie?: string | null;
  acceptLanguage?: string | null;
  shopDefault?: string | null;
}): Lang {
  if (isLang(opts.customer)) return opts.customer;
  if (isLang(opts.cookie)) return opts.cookie;
  return fromAcceptLanguage(opts.acceptLanguage) ?? (isLang(opts.shopDefault) ? opts.shopDefault : DEFAULT_LANG);
}

export type Vars = Record<string, string | number>;
export type T = (key: MessageKey, vars?: Vars) => string;

export function translator(lang: Lang): T {
  const dict: Dictionary = DICTIONARIES[lang] ?? en;
  const plural = new Intl.PluralRules(localeOf(lang));
  return (key, vars) => {
    const msg = dict[key] ?? en[key];
    const text = typeof msg === "string" ? msg : msg[plural.select(Number(vars?.count ?? 0)) === "one" ? "one" : "other"];
    return vars ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : text;
  };
}
