import { requireAdmin } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { ActionButton } from "@/components/ui/confirm-action";
import { revokeAdmin } from "../actions";
import { GrantForm } from "./grant-form";

export const metadata = { title: "Admins" };

type Admin = { user_id: string; email: string; role: string; created_at: string };

export default async function AdminAdmins() {
  const { supabase, user, isOwner } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_list_admins");
  if (error) throw new Error(error.message);
  const admins = (data ?? []) as Admin[];
  return (
    <>
      <PageHeader
        title="Admins"
        description="Owners can do everything here. Support admins can look at shops and the audit log but can't change anything."
      />
      <section className="panel" aria-label="Admins">
        <ul className="divide-y divide-line text-sm">
          {admins.map((a) => (
            <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="break-all">
                {a.email}
                {a.user_id === user.id && <span className="text-subtle"> (you)</span>}
              </span>
              <span className="flex items-center gap-3">
                <span className={a.role === "owner" ? "badge badge-accent" : "badge badge-neutral"}>{a.role}</span>
                {isOwner && (
                  <ActionButton
                    action={revokeAdmin}
                    fields={{ user: a.user_id }}
                    label="Remove"
                    pendingLabel="Removing…"
                    success={`${a.email} is no longer an admin.`}
                    confirm={{
                      title: "Remove this admin?",
                      body: `${a.email} loses access to the admin area at once.`,
                      confirmLabel: "Remove admin",
                      danger: true,
                    }}
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
      {isOwner && (
        <section className="panel" aria-labelledby="grant-h">
          <div className="panel-head">
            <h2 id="grant-h" className="panel-title">
              Add or change an admin
            </h2>
          </div>
          <div className="panel-pad">
            <GrantForm />
          </div>
        </section>
      )}
    </>
  );
}
