import Link from "next/link";
import { requireStaffMerchant } from "@/lib/session";
import { listMembers, listRules } from "@/lib/members";
import { nextMilestone, unlockedRate, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints } from "@/lib/money";
import AddCustomerForm from "./add-form";

export default async function CustomersPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const [members, rules] = await Promise.all([listMembers(supabase, merchant.id), listRules(supabase, merchant.id)]);
  const money = (m: number) => formatMoney(m, merchant.currency);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Customers</h1>
      <AddCustomerForm />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Total paid</th>
              <th>Visits</th>
              <th>Points</th>
              <th>Unlocked rate</th>
              <th>Next milestone</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const ms = nextMilestone(rules as Rule[], m.lifetime_spend_minor, m.visit_count, money);
              return (
                <tr key={m.id}>
                  <td>
                    <div className="font-medium">{m.customer?.name || "Unnamed"}</div>
                    <div className="text-xs text-stone-500">{m.customer?.email ?? m.customer?.phone}</div>
                  </td>
                  <td>{money(m.lifetime_spend_minor)}</td>
                  <td>{m.visit_count}</td>
                  <td className="font-semibold">{formatPoints(m.points_balance)}</td>
                  <td>{unlockedRate(rules as Rule[], m.lifetime_spend_minor, m.visit_count)} pts = {money(100)}</td>
                  <td className="text-xs text-stone-600">
                    {ms ? (
                      <>
                        {ms.label}
                        <div className="mt-1 h-1.5 w-32 rounded bg-stone-200">
                          <div className="h-1.5 rounded bg-emerald-600" style={{ width: `${ms.pct}%` }} />
                        </div>
                      </>
                    ) : (
                      "Best rate unlocked"
                    )}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <Link className="btn-quiet mr-2" href={`/dashboard/till?member=${m.id}`}>
                      Order
                    </Link>
                    <Link className="btn-quiet" href={`/dashboard/customers/${m.id}`}>
                      Statement
                    </Link>
                  </td>
                </tr>
              );
            })}
            {members.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-stone-500">
                  No customers yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
