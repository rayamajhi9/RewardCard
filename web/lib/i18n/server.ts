import "server-only";
import { cookies, headers } from "next/headers";
import { pickLanguage, translator, LANG_COOKIE, type Lang } from "./index";

// The language for this request: the signed-in customer's saved choice, then
// the language cookie, then the browser, then the shop's default.
export async function requestLang(opts: { customer?: string | null; shopDefault?: string | null } = {}): Promise<Lang> {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return pickLanguage({
    customer: opts.customer,
    cookie: jar.get(LANG_COOKIE)?.value,
    acceptLanguage: h.get("accept-language"),
    shopDefault: opts.shopDefault,
  });
}

export async function requestT(opts?: { customer?: string | null; shopDefault?: string | null }) {
  const lang = await requestLang(opts);
  return { lang, t: translator(lang) };
}
