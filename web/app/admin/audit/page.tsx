import { requireAdmin } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { AuditList, type AuditRow } from "../audit-list";

export const metadata = { title: "Audit log" };

export default async function AdminAudit() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_audit", { p_limit: 200 });
  if (error) throw new Error(error.message);
  return (
    <>
      <PageHeader title="Audit log" description="Every admin action, newest first. Entries can't be edited or deleted." />
      <section className="panel" aria-label="Audit log">
        <AuditList rows={(data ?? []) as AuditRow[]} showShop />
      </section>
    </>
  );
}
