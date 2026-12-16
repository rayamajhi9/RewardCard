import Link from "next/link";
import { UserPlus } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { searchMembers, type MemberRow } from "@/lib/members";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import TillForm from "./till-form";

export const metadata = { title: "Till" };

export default async function TillPage({ searchParams }: PageProps<"/dashboard/till">) {
  const { supabase, merchant, role, outletId } = await requireStaffMerchant();
  if (!can(role, "sell")) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Record an order" />
        <div className="panel">
          <EmptyState icon={UserPlus} title="Your role can't record sales">
            Ask an owner or admin if you need to use the till.
          </EmptyState>
        </div>
      </div>
    );
  }
  const sp = await searchParams;
  const preselect = typeof sp.member === "string" ? sp.member : "";
  // the newest customers load with the page; the till searches the database for the rest
  const [first, chosen, outletRes] = await Promise.all([
    searchMembers(supabase, merchant.id, { limit: 30 }),
    preselect ? searchMembers(supabase, merchant.id, { id: preselect, limit: 1 }) : null,
    supabase.from("outlets").select("id, name").eq("merchant_id", merchant.id).eq("status", "active").order("created_at"),
  ]);
  if (outletRes.error) throw outletRes.error;
  const members: MemberRow[] = [...(chosen?.rows ?? []), ...first.rows.filter((m) => m.id !== preselect)];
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
          canVoid={can(role, "void")}
          outlets={outletRes.data ?? []}
          fixedOutlet={outletId}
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
