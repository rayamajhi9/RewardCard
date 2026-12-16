// IANA zone names for pickers. Node's ICU still lists a few old spellings
// (Asia/Katmandu, Asia/Calcutta); show the current names, which Postgres knows too.
const RENAMED: Record<string, string> = {
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Godthab": "America/Nuuk",
};

export function timeZones(): string[] {
  return [...new Set(Intl.supportedValuesOf("timeZone").map((z) => RENAMED[z] ?? z))].sort();
}
