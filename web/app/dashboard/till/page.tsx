import Link from "next/link";
import { UserPlus } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { listMembers } from "@/lib/members";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import TillForm from "./till-form";

export const metadata = { title: "Till" };

export default async function TillPage({ searchParams }: PageProps<"/dashboard/till">) {
  const { supabase, merchant, role } = await requireStaffMerchant();
  const members = await listMembers(supabase, merchant.id);
  const sp = await searchParams;
  const preselect = typeof sp.member === "string" ? sp.member : "";
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Record an order"
        description="Find the customer, enter the bill, ask if they want to use points, then confirm."
      />
      {members.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={UserPlus}
            title="Add a customer first"
            action={
              <Link href="/dashboard/customers" className="btn">
                Go to Customers
              </Link>
            }
          >
            Orders earn points for a customer, so the till needs at least one.
          </EmptyState>
        </div>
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
