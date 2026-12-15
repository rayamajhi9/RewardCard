import { requireStaffMerchant } from "@/lib/session";
import { formatPoints } from "@/lib/money";
import CodeForm from "./code-form";
import { cancelVoucher, markUsed } from "./actions";

type Row = {
  id: string;
  claim_code: string;
  status: string;
  points: number;
  created_at: string;
  reward: { name: string } | null;
  membership: { customer: { name: string | null; email: string | null } | null } | null;
};

const STATUS: Record<string, string> = {
  available: "Ready to use",
  pending: "Ready to use",
  fulfilled: "Used",
  cancelled: "Cancelled, points returned",
  expired: "Expired",
};

export default async function VouchersPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const { data, error } = await supabase
    .from("redemptions")
    .select(
      "id, claim_code, status, points, created_at, reward:rewards(name), membership:memberships(customer:customers(name, email))",
    )
    .eq("merchant_id", merchant.id)
    .not("reward_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const rows = (data ?? []) as unknown as Row[];
  const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: merchant.timezone });
  const open = rows.filter((r) => r.status === "available" || r.status === "pending").length;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Vouchers</h1>
        <p className="mt-1 max-w-3xl text-sm text-stone-600">
          When a customer claims a reward they get a code. Type it here when they show it at the counter, then
          hand over the reward. {open} {open === 1 ? "voucher is" : "vouchers are"} waiting to be used.
        </p>
      </div>
      <section className="card">
        <CodeForm />
      </section>
      <section className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Reward</th>
              <th>Customer</th>
              <th>Points</th>
              <th>Claimed</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const c = r.membership?.customer;
              const live = r.status === "available" || r.status === "pending";
              return (
                <tr key={r.id} className={live ? "" : "text-stone-400"}>
                  <td className="font-mono">{r.claim_code}</td>
                  <td>{r.reward?.name ?? "Removed reward"}</td>
                  <td>{c?.name || c?.email || "Member"}</td>
                  <td>{formatPoints(r.points)}</td>
                  <td>{fmt.format(new Date(r.created_at))}</td>
                  <td>{STATUS[r.status] ?? r.status}</td>
                  <td>
                    {live && (
                      <div className="flex flex-wrap justify-end gap-2">
                        <form action={markUsed}>
                          <input type="hidden" name="code" value={r.claim_code} />
                          <button className="btn-quiet">Mark used</button>
                        </form>
                        <form action={cancelVoucher}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="btn-quiet">Cancel and refund</button>
                        </form>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-stone-500">
                  No vouchers yet. They appear here once customers claim rewards.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
