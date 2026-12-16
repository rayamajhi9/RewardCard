import { redirect } from "next/navigation";
import { requireStaffMerchant } from "@/lib/session";
import { can, ROLE_LABELS, type Role } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { ActionButton } from "@/components/ui/confirm-action";
import { InviteForm, RoleForm, type OutletChoice } from "./staff-forms";
import { removeStaff, revokeInvite } from "./actions";

export const metadata = { title: "Staff" };

type Member = {
  id: string;
  user_id: string;
  email: string | null;
  role: Role;
  outlet_id: string | null;
  created_at: string;
  is_me: boolean;
};
type Invite = { id: string; email: string; role: Role; outlet_id: string | null; expires_at: string };

const ALL_ROLES: Role[] = ["owner", "admin", "outlet_manager", "cashier", "staff"];

// Mirrors may_manage() in 20261216150000_staff_invites.sql: which roles the
// signed-in person may hand out, and whose rows they may change.
function grantable(me: string | null): Role[] {
  if (me === "owner") return ALL_ROLES;
  if (me === "admin") return ALL_ROLES.filter((r) => r !== "owner");
  if (me === "outlet_manager") return ["cashier", "staff"];
  return [];
}

export default async function StaffPage() {
  const { supabase, merchant, role, outletId } = await requireStaffMerchant();
  if (!can(role, "staff")) redirect("/dashboard");

  const [staffRes, inviteRes, outletRes] = await Promise.all([
    supabase.rpc("list_staff", { p_merchant: merchant.id }),
    supabase
      .from("staff_invites")
      .select("id, email, role, outlet_id, expires_at")
      .eq("merchant_id", merchant.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at"),
    supabase.from("outlets").select("id, name").eq("merchant_id", merchant.id).neq("status", "closed").order("created_at"),
  ]);
  if (staffRes.error) throw staffRes.error;
  if (inviteRes.error) throw inviteRes.error;
  if (outletRes.error) throw outletRes.error;

  const people = (staffRes.data ?? []) as Member[];
  const invites = (inviteRes.data ?? []) as Invite[];
  const outlets = (outletRes.data ?? []) as OutletChoice[];
  const outletName = (id: string | null) => outlets.find((o) => o.id === id)?.name ?? null;
  const roles = grantable(role);
  const fixedOutlet = role === "outlet_manager" ? (outlets.find((o) => o.id === outletId) ?? null) : null;
  const mayEdit = (m: Member) =>
    !m.is_me &&
    (role === "owner" ||
      (role === "admin" && m.role !== "owner") ||
      (role === "outlet_manager" && ["cashier", "staff"].includes(m.role) && m.outlet_id === outletId));
  const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: merchant.timezone });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Staff"
        description="Who can use this dashboard, and what each person can do. Outlet roles only see their own outlet."
      />

      <section className="panel" aria-labelledby="people-h">
        <div className="panel-head">
          <h2 id="people-h" className="panel-title">
            People <span className="text-subtle font-normal">({people.length})</span>
          </h2>
        </div>
        <ul className="divide-y divide-line">
          {people.map((m) => {
            const where = outletName(m.outlet_id);
            return (
              <li key={m.id}>
                <details className="group">
                  <summary
                    className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 ${mayEdit(m) ? "cursor-pointer" : "pointer-events-none"} list-none`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">
                        {m.email ?? "Unknown email"} {m.is_me && <span className="text-subtle font-normal">(you)</span>}
                      </span>
                      <span className="block text-xs text-subtle">
                        {ROLE_LABELS[m.role]}
                        {where ? ` at ${where}` : ""}
                      </span>
                    </span>
                    {mayEdit(m) && <span className="btn-quiet btn-sm">Edit</span>}
                  </summary>
                  {mayEdit(m) && (
                    <div className="flex flex-col gap-4 border-t border-line px-4 py-4 sm:px-5">
                      <RoleForm
                        staffId={m.id}
                        current={m.role}
                        currentOutlet={m.outlet_id}
                        roles={roles.includes(m.role) ? roles : [m.role, ...roles]}
                        outlets={outlets}
                        fixedOutlet={fixedOutlet}
                      />
                      <div>
                        <ActionButton
                          action={removeStaff}
                          fields={{ id: m.id }}
                          label="Remove from this shop"
                          pendingLabel="Removing…"
                          success="Removed."
                          className="btn-quiet btn-sm text-danger"
                          confirm={{
                            title: "Remove this person?",
                            body: `${m.email ?? "They"} will lose access to ${merchant.name} straight away. Their past sales stay on record.`,
                            confirmLabel: "Remove",
                            danger: true,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      {invites.length > 0 && (
        <section className="panel" aria-labelledby="inv-h">
          <div className="panel-head">
            <h2 id="inv-h" className="panel-title">Waiting to sign in</h2>
          </div>
          <ul className="divide-y divide-line">
            {invites.map((i) => {
              const where = outletName(i.outlet_id);
              return (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{i.email}</span>
                    <span className="block text-xs text-subtle">
                      {ROLE_LABELS[i.role]}
                      {where ? ` at ${where}` : ""} · invite ends {fmt.format(new Date(i.expires_at))}
                    </span>
                  </span>
                  <ActionButton
                    action={revokeInvite}
                    fields={{ id: i.id }}
                    label="Cancel invite"
                    pendingLabel="Cancelling…"
                    success="Invite cancelled."
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {roles.length > 0 && (
        <section className="panel" aria-labelledby="new-h">
          <div className="panel-head">
            <h2 id="new-h" className="panel-title">Invite someone</h2>
          </div>
          <div className="panel-pad flex flex-col gap-4">
            <p className="text-sm text-muted">
              We don&apos;t email invites yet. Tell the person to sign in on this site with the email you enter here; they
              join {merchant.name} as soon as they do.
            </p>
            <InviteForm roles={roles} outlets={outlets} fixedOutlet={fixedOutlet} />
          </div>
        </section>
      )}
    </div>
  );
}
