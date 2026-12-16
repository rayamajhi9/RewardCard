"use server";

import { revalidatePath } from "next/cache";
import { normaliseContact } from "@/lib/phone";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { parseCsv } from "@/lib/csv";
import { toMinor } from "@/lib/money";
import { zonedToUtc } from "@/lib/time";

const IMPORT_COLUMNS = [
  "customer_name",
  "contact",
  "order_date",
  "order_time",
  "gross_amount",
  "ref",
  "points_redeemed",
] as const;

export type ImportResult = { imported: number; skipped: number; errors: string[] } | { error: string };

// The prototype's bulk order import: new customers are created, and orders are
// recorded oldest first so brackets and balances build up in order.
export async function importOrders(_: ImportResult | null, form: FormData): Promise<ImportResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "data")) return { error: "Only owners and admins can import." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  if (file.size > 2_000_000) return { error: "File is over 2 MB. Split it into smaller files." };
  const rows = parseCsv(await file.text());
  if (rows.length < 2) return { error: "The file has no data rows." };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, header.indexOf(c)]));
  const missing = IMPORT_COLUMNS.filter((c) => idx[c] < 0 && c !== "order_time" && c !== "ref" && c !== "points_redeemed");
  if (missing.length) return { error: `Missing columns: ${missing.join(", ")}` };

  const errors: string[] = [];
  const parsed = rows.slice(1).flatMap((r, i) => {
    const line = i + 2;
    const cell = (c: (typeof IMPORT_COLUMNS)[number]) => (idx[c] >= 0 ? (r[idx[c]] ?? "").trim() : "");
    try {
      const at = zonedToUtc(cell("order_date"), cell("order_time"), merchant.timezone);
      if (Number.isNaN(at.getTime())) throw new Error("bad date");
      return [
        {
          line,
          name: cell("customer_name"),
          contact: cell("contact"),
          at,
          gross: toMinor(cell("gross_amount"), merchant.currency),
          ref: cell("ref"),
          redeem: Math.max(0, Math.floor(Number(cell("points_redeemed") || 0)) || 0),
        },
      ];
    } catch (e) {
      errors.push(`Line ${line}: ${(e as Error).message}`);
      return [];
    }
  });
  parsed.sort((a, b) => a.at.getTime() - b.at.getTime());

  let imported = 0;
  let skipped = 0;
  const members = new Map<string, string>();
  for (const row of parsed) {
    if (!row.contact) {
      errors.push(`Line ${row.line}: contact is empty`);
      continue;
    }
    const read = normaliseContact(row.contact, merchant.country);
    if ("error" in read) {
      errors.push(`Line ${row.line}: ${read.error}`);
      continue;
    }
    row.contact = read.contact;
    let membership = members.get(row.contact.toLowerCase());
    if (!membership) {
      const { data, error } = await supabase.rpc("enrol_member", {
        p_merchant: merchant.id,
        p_name: row.name,
        p_contact: row.contact,
      });
      if (error) {
        errors.push(`Line ${row.line}: ${error.message}`);
        continue;
      }
      membership = data as string;
      members.set(row.contact.toLowerCase(), membership);
    }
    const { count } = row.ref
      ? await supabase.from("orders").select("id", { count: "exact", head: true }).eq("merchant_id", merchant.id).eq("external_ref", row.ref)
      : { count: 0 };
    if (count) {
      skipped++;
      continue;
    }
    const { error } = await supabase.rpc("record_order", {
      p_merchant: merchant.id,
      p_membership: membership,
      p_amount_minor: row.gross,
      p_external_ref: row.ref || `IMPORT-${row.line}-${row.at.getTime()}`,
      p_outlet: null,
      p_redeem_points: row.redeem,
      p_ordered_at: row.at.toISOString(),
    });
    if (error) errors.push(`Line ${row.line}: ${error.message}`);
    else imported++;
  }
  revalidatePath("/dashboard", "layout");
  return { imported, skipped, errors };
}

export type FixPhoneResult = { ok: string } | { error: string } | null;

// Rewrites one member's phone into international form (owners and admins).
// The database refuses customers shared with other shops or with their own login.
export async function fixPhone(_: FixPhoneResult, form: FormData): Promise<FixPhoneResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "data")) return { error: "Only owners and admins can change phone numbers." };
  const customer = String(form.get("customer") ?? "");
  const phone = String(form.get("phone") ?? "").trim();
  if (!customer || !phone) return { error: "Enter the phone number." };
  const { data, error } = await supabase.rpc("set_member_phone", {
    p_merchant: merchant.id,
    p_customer: customer,
    p_phone: phone,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/data");
  return { ok: `Saved as ${data}.` };
}
