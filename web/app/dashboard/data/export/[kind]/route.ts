import { requireStaffMerchant } from "@/lib/session";
import { minorToDecimal } from "@/lib/money";
import { can } from "@/lib/permissions";
import { toCsv } from "@/lib/csv";
import { fetchAll, listMembers } from "@/lib/members";

const SAMPLE = toCsv(
  ["customer_name", "contact", "order_date", "order_time", "gross_amount", "ref", "points_redeemed"],
  [
    ["Sample Customer", "sample@example.com", "2026-11-01", "12:30", "320.00", "ORD-1001", "0"],
    ["Sample Customer", "sample@example.com", "2026-12-01", "18:05", "280.00", "ORD-1002", "100"],
  ],
);

function file(body: string, name: string, type = "text/csv; charset=utf-8") {
  return new Response(body, {
    headers: { "content-type": type, "content-disposition": `attachment; filename="${name}"` },
  });
}

export async function GET(_: Request, ctx: RouteContext<"/dashboard/data/export/[kind]">) {
  const { kind } = await ctx.params;
  if (kind === "sample") return file(SAMPLE, "rewardcard-sample-orders.csv");
  const { supabase, merchant, role } = await requireStaffMerchant();
  // exports hold every customer's contact details: owners and admins only
  if (!can(role, "data")) {
    return new Response("Only owners and admins can export data.", { status: 403 });
  }
  const members = await listMembers(supabase, merchant.id);
  const day = new Date().toISOString().slice(0, 10);

  // every row, in pages of 1,000 (the API's per-request limit)
  let orders;
  try {
    orders = await fetchAll((from, to) =>
      supabase
        .from("orders")
        .select(
          "id, membership_id, external_ref, ordered_at, amount_minor, points_redeemed, discount_minor, net_minor, redeem_rate, voided_at",
        )
        .eq("merchant_id", merchant.id)
        .order("ordered_at")
        .order("id")
        .range(from, to),
    );
  } catch (e) {
    return new Response((e as Error).message, { status: 500 });
  }
  const byId = new Map(members.map((m) => [m.id, m]));

  if (kind === "orders") {
    // on Free, the order export covers the last 30 days; the full backup ("all") is never limited
    const { data: since, error: sinceError } = await supabase.rpc("history_since", { p_merchant: merchant.id });
    if (sinceError) return new Response(sinceError.message, { status: 500 });
    if (since) { const cut = new Date(since as string).getTime(); orders = orders.filter((o) => new Date(o.ordered_at).getTime() >= cut); }
    return file(
      toCsv(
        ["order_date_utc", "ref", "customer_name", "contact", "gross", "points_redeemed", "discount", "net_paid", "redeem_rate", "currency", "voided_utc"],
        orders.map((o) => {
          const m = o.membership_id ? byId.get(o.membership_id) : undefined;
          return [
            o.ordered_at,
            o.external_ref,
            m?.customer?.name,
            m?.customer?.email ?? m?.customer?.phone,
            minorToDecimal(o.amount_minor, merchant.currency),
            o.points_redeemed,
            minorToDecimal(o.discount_minor, merchant.currency),
            minorToDecimal(o.net_minor, merchant.currency),
            o.redeem_rate,
            merchant.currency,
            o.voided_at ?? "",
          ];
        }),
      ),
      `${merchant.slug}-orders-${day}.csv`,
    );
  }
  if (kind === "customers") {
    return file(
      toCsv(
        ["name", "email", "phone", "total_paid", "visits", "points", "joined_utc"],
        members.map((m) => [
          m.customer?.name,
          m.customer?.email,
          m.customer?.phone,
          minorToDecimal(m.lifetime_spend_minor, merchant.currency),
          m.visit_count,
          m.points_balance,
          m.created_at,
        ]),
      ),
      `${merchant.slug}-customers-${day}.csv`,
    );
  }
  if (kind === "all") {
    const [{ data: rules }, ledger] = await Promise.all([
      supabase.from("earning_rules").select("*").eq("merchant_id", merchant.id),
      fetchAll((from, to) =>
        supabase.from("points_ledger").select("*").eq("merchant_id", merchant.id).order("created_at").order("id").range(from, to),
      ),
    ]);
    const body = JSON.stringify({ exported_at: new Date().toISOString(), merchant, rules, members, orders, ledger }, null, 2);
    return file(body, `${merchant.slug}-export-${day}.json`, "application/json");
  }
  return new Response("Not found", { status: 404 });
}
