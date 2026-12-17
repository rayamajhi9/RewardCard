import Link from "next/link";
import { redirect } from "next/navigation";
import { QrCode } from "lucide-react";
import { timeZones } from "@/lib/time-zones";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { OutletForm, type Outlet } from "./outlet-form";

export const metadata = { title: "Outlets" };

const STATUS: Record<Outlet["status"], [string, string]> = {
  active: ["Open", "badge-success"],
  paused: ["Paused", "badge-warning"],
  closed: ["Closed", "badge-neutral"],
};

export default async function OutletsPage() {
  const { supabase, merchant, role, outletId } = await requireStaffMerchant();
  const manageAll = can(role, "outlets");
  if (!manageAll && !(role === "outlet_manager" && outletId)) redirect("/dashboard");
  let query = supabase
    .from("outlets")
    .select("id, name, status, phone, email, timezone, address")
    .eq("merchant_id", merchant.id)
    .order("created_at");
  if (!manageAll && outletId) query = query.eq("id", outletId);
  const { data, error } = await query;
  if (error) throw error;
  const outlets = (data ?? []) as Outlet[];
  const zones = timeZones();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Outlets"
        description="Each branch or counter where you take sales. Sales are recorded against the outlet the till is at."
      />
      {outlets.map((o) => {
        const [label, tone] = STATUS[o.status];
        const where = [o.address.line1, o.address.city].filter(Boolean).join(", ");
        return (
          <section key={o.id} className="panel" aria-labelledby={`h-${o.id}`}>
            <details>
              <summary className="panel-head cursor-pointer list-none">
                <span className="min-w-0">
                  <span id={`h-${o.id}`} className="panel-title block">{o.name}</span>
                  <span className="block truncate text-xs text-subtle">{where || "No address yet"}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className={`badge ${tone}`}>{label}</span>
                  <span className="btn-quiet btn-sm">Edit</span>
                </span>
              </summary>
              <div className="panel-pad border-t border-line">
                <OutletForm outlet={o} zones={zones} shopZone={merchant.timezone} />
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-sm text-muted">Customers scan the check-in poster to check in once a day.</p>
                  <Link href={`/dashboard/outlets/${o.id}/poster`} className="btn-quiet btn-sm">
                    <QrCode aria-hidden size={16} /> Check-in poster
                  </Link>
                </div>
              </div>
            </details>
          </section>
        );
      })}
      {manageAll && (
        <section className="panel" aria-labelledby="new-outlet-h">
          <div className="panel-head">
            <h2 id="new-outlet-h" className="panel-title">Add an outlet</h2>
          </div>
          <div className="panel-pad">
            <OutletForm zones={zones} shopZone={merchant.timezone} />
          </div>
        </section>
      )}
    </div>
  );
}
