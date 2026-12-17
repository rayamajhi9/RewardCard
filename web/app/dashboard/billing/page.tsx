import { redirect } from "next/navigation";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { billingHelp, manualPaymentDetails } from "@/lib/providers/payments";
import { PLAN_COLUMNS, paymentLines, type BillingOverview, type PaymentNotice, type PlanRow } from "@/lib/billing";
import { BillingView } from "./billing-view";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "settings")) redirect("/dashboard");
  const [{ data, error }, plans, noticeRes] = await Promise.all([
    supabase.rpc("billing_overview", { p_merchant: merchant.id }),
    supabase.from("plans").select(PLAN_COLUMNS).order("sort"),
    supabase.rpc("billing_payment_notice", { p_merchant: merchant.id }),
  ]);
  if (error) throw error;
  if (plans.error) throw plans.error;
  if (noticeRes.error) throw noticeRes.error;
  return (
    <BillingView
      b={data as BillingOverview}
      plans={(plans.data ?? []) as PlanRow[]}
      notice={(noticeRes.data ?? null) as PaymentNotice | null}
      today={new Intl.DateTimeFormat("en-CA", { timeZone: merchant.timezone }).format(new Date())}
      tz={merchant.timezone}
      details={paymentLines(manualPaymentDetails())}
      help={billingHelp()}
    />
  );
}
