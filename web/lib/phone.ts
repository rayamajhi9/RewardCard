import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

export type ContactResult = { contact: string; error?: undefined } | { contact?: undefined; error: string };

// Phone numbers are stored in international form (E.164: +9779800000201).
// A number typed without a country code is read as the shop's country.
export function normalisePhone(input: string, country = "NP"): string | null {
  const text = input.trim();
  if (!text) return null;
  const parsed = parsePhoneNumberFromString(text.replace(/^00/, "+"), country as CountryCode);
  return parsed && parsed.isValid() ? parsed.number : null;
}

// Staff type "an email or phone": emails pass through, phones become E.164.
export function normaliseContact(input: string, country = "NP"): ContactResult {
  const text = input.trim();
  if (!text) return { error: "Enter an email or phone number." };
  if (text.includes("@")) return { contact: text.toLowerCase() };
  const phone = normalisePhone(text, country);
  return phone
    ? { contact: phone }
    : { error: `That doesn't look like a phone number. Include the country code, like +977 98XXXXXXXX.` };
}

// +9779800000201 -> "+977 980-0000201" style, for display
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}
