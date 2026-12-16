import { requireStaffMerchant } from "@/lib/session";
import { listMembers, memberLabel } from "@/lib/members";
import TillForm from "./till-form";

export default async function TillPage({ searchParams }: PageProps<"/dashboard/till">) {
  const { supabase, merchant } = await requireStaffMerchant();
  const [members, { data: rw }] = await Promise.all([
    listMembers(supabase, merchant.id),
    supabase
      .from("rewards")
      .select("name, points_cost")
      .eq("merchant_id", merchant.id)
      .eq("active", true)
      .order("points_cost")
      .limit(1),
  ]);
  const cheapest = (rw?.[0] as { name: string; points_cost: number } | undefined) ?? null;
  const sp = await searchParams;
  const preselect = typeof sp.member === "string" ? sp.member : "";
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Record an order</h1>
        <p className="mt-1 text-sm text-stone-600">
          Points earned on this bill can be spent on it straight away. The preview updates as you type.
        </p>
      </div>
      {members.length === 0 ? (
        <p className="card text-sm">Add a customer first, on the Customers page.</p>
      ) : (
        <TillForm
          currency={merchant.currency}
          preselect={preselect}
          cheapestReward={cheapest}
          members={members.map((m) => ({ id: m.id, label: memberLabel(m), points: m.points_balance }))}
        />
      )}
    </div>
  );
}
