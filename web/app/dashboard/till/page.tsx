import { requireStaffMerchant } from "@/lib/session";
import { listMembers } from "@/lib/members";
import TillForm from "./till-form";

export default async function TillPage({ searchParams }: PageProps<"/dashboard/till">) {
  const { supabase, merchant, role } = await requireStaffMerchant();
  const members = await listMembers(supabase, merchant.id);
  const sp = await searchParams;
  const preselect = typeof sp.member === "string" ? sp.member : "";
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Record an order</h1>
        <p className="mt-1 text-sm text-muted">
          Find the customer, enter the bill, ask if they want to use points, then confirm.
        </p>
      </div>
      {members.length === 0 ? (
        <p className="card text-sm">Add a customer first, on the Customers page.</p>
      ) : (
        <TillForm
          merchantId={merchant.id}
          currency={merchant.currency}
          preselect={preselect}
          canVoid={role === "owner" || role === "manager"}
          members={members.map((m) => ({
            id: m.id,
            name: m.customer?.name || "Unnamed member",
            contact: m.customer?.phone ?? m.customer?.email ?? "",
            points: m.points_balance,
          }))}
        />
      )}
    </div>
  );
}
