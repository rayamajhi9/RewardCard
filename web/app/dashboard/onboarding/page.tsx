import Link from "next/link";
import { timeZones } from "@/lib/time-zones";
import { redirect } from "next/navigation";
import { Check, Circle } from "lucide-react";
import { getStaffMerchant } from "@/lib/session";
import { can, type Role } from "@/lib/permissions";
import { COUNTRIES, countryName } from "@/lib/brand";
import { BrandingForm, ProfileForm, ProgrammeForm, ActivateButton } from "../settings/forms";
import { loadMerchantSettings } from "../settings/load";
import { OutletForm, type Outlet } from "../outlets/outlet-form";
import { InviteForm } from "../staff/staff-forms";
import ShopForm from "./shop-form";
import { PlanChooser } from "../billing/plan-chooser";
import { PLAN_COLUMNS, allowances, lastDay, stateSentence, type BillingOverview, type PlanRow } from "@/lib/billing";

export const metadata = { title: "Set up your shop" };

const STEPS = [
  { title: "Your shop", lead: "Name, customer link, country, time zone and currency." },
  { title: "Business details", lead: "The legal name and how customers can reach you." },
  { title: "Outlets", lead: "Each branch or counter where you take sales. You start with one called Main." },
  { title: "Programme", lead: "How much of a bill points may pay for. Earning rules start from sensible defaults." },
  { title: "Staff", lead: "Invite the people who will use the till. You can skip this and do it later." },
  { title: "Customer card", lead: "How your card looks to customers." },
  { title: "Plan", lead: "You start with a free 14-day Growth trial. Choose a plan now, or later on the Billing page." },
  { title: "Review and open", lead: "Check the essentials, then open the shop so customers can join." },
];

export default async function OnboardingPage({ searchParams }: PageProps<"/dashboard/onboarding">) {
  const { supabase, merchant, role } = await getStaffMerchant();
  const sp = await searchParams;
  const asked = Number(Array.isArray(sp.step) ? sp.step[0] : sp.step) || (merchant ? 2 : 1);
  const step = merchant ? Math.min(Math.max(asked, 1), STEPS.length) : 1;
  if (merchant && !can(role, "settings")) redirect("/dashboard");

  const countries = COUNTRIES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));
  const zones = timeZones();

  let body: React.ReactNode = null;
  if (!merchant) {
    body = <ShopForm countries={countries} zones={zones} />;
  } else {
    const settings = await loadMerchantSettings(supabase, merchant.id);

    if (step === 1) {
      body = (
        <p className="notice notice-success">
          <Check aria-hidden size={16} className="mt-0.5 shrink-0" />
          <span>
            {merchant.name} is created at /m/{merchant.slug}, in {merchant.currency}. The currency and link are fixed now.
          </span>
        </p>
      );
    } else if (step === 2) {
      body = <ProfileForm m={settings} countries={countries} />;
    } else if (step === 3) {
      const { data, error: e } = await supabase
        .from("outlets")
        .select("id, name, status, phone, email, timezone, address")
        .eq("merchant_id", merchant.id)
        .order("created_at");
      if (e) throw e;
      body = (
        <div className="flex flex-col gap-5">
          {((data ?? []) as Outlet[]).map((o) => (
            <div key={o.id} className="rounded-[var(--radius-panel)] border border-line p-4">
              <OutletForm outlet={o} zones={zones} shopZone={merchant.timezone} />
            </div>
          ))}
          <details className="rounded-[var(--radius-panel)] border border-dashed border-line p-4">
            <summary className="cursor-pointer font-medium">Add another outlet</summary>
            <div className="mt-4">
              <OutletForm zones={zones} shopZone={merchant.timezone} />
            </div>
          </details>
        </div>
      );
    } else if (step === 4) {
      const { count } = await supabase
        .from("earning_rules")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchant.id);
      body = (
        <div className="flex flex-col gap-4">
          <ProgrammeForm m={settings} />
          <p className="text-sm text-muted">
            Your shop starts with {count ?? 0} earning rules for spend, bill size and visits.{" "}
            <Link href="/dashboard/rules" className="font-medium underline">
              Review them
            </Link>{" "}
            any time.
          </p>
        </div>
      );
    } else if (step === 5) {
      const { data } = await supabase.from("outlets").select("id, name").eq("merchant_id", merchant.id).neq("status", "closed").order("created_at");
      const roles: Role[] = ["admin", "outlet_manager", "cashier", "staff"];
      if (role === "owner") roles.unshift("owner");
      body = (
        <div className="flex flex-col gap-4">
          <InviteForm roles={roles} outlets={data ?? []} fixedOutlet={null} />
          <p className="text-sm text-muted">
            Invited people join when they sign in with that email. See everyone on the{" "}
            <Link href="/dashboard/staff" className="font-medium underline">
              Staff page
            </Link>
            .
          </p>
        </div>
      );
    } else if (step === 6) {
      body = <BrandingForm m={settings} />;
    } else if (step === 7) {
      const [{ data, error: e }, plans] = await Promise.all([
        supabase.rpc("billing_overview", { p_merchant: merchant.id }),
        supabase.from("plans").select(PLAN_COLUMNS).order("sort"),
      ]);
      if (e) throw e;
      if (plans.error) throw plans.error;
      const b = data as BillingOverview;
      body = (
        <div className="flex flex-col gap-4">
          <p className="text-sm">{stateSentence(b, merchant.timezone)}</p>
          {b.can_manage ? (
            <PlanChooser plan={b.plan} state={b.state} prices={b.prices} pay_currency={b.pay_currency} open_invoice={b.open_invoice} paidUntil={lastDay(b.period_end, merchant.timezone)} limits={allowances((plans.data ?? []) as PlanRow[])} />
          ) : (
            <p className="text-sm text-muted">Only the shop&apos;s owner can choose the plan.</p>
          )}
          <p className="text-sm text-muted">
            Choosing a paid plan gives you an invoice to pay. See it any time on the{" "}
            <Link href="/dashboard/billing" className="font-medium underline">
              Billing page
            </Link>
            .
          </p>
        </div>
      );
    } else {
      const [{ count: outlets }, { count: staff }] = await Promise.all([
        supabase.from("outlets").select("id", { count: "exact", head: true }).eq("merchant_id", merchant.id).eq("status", "active"),
        supabase.from("staff").select("id", { count: "exact", head: true }).eq("merchant_id", merchant.id),
      ]);
      const checks: [string, boolean, number][] = [
        ["Business name and country", Boolean(settings.name && settings.country), 2],
        ["Contact email or phone for customers", Boolean(settings.contact_email || settings.contact_phone), 2],
        [`${outlets ?? 0} open outlet${outlets === 1 ? "" : "s"}`, (outlets ?? 0) > 0, 3],
        [`${staff ?? 0} staff member${staff === 1 ? "" : "s"}`, true, 5],
        ["Customer card name and colour", Boolean(settings.card_name || settings.brand_color), 6],
      ];
      body = (
        <div className="flex flex-col gap-5">
          <ul className="flex flex-col gap-2 text-sm">
            {checks.map(([label, ok, back]) => (
              <li key={label} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  {ok ? <Check aria-hidden size={16} className="text-success" /> : <Circle aria-hidden size={16} className="text-subtle" />}
                  {label}
                  {!ok && <span className="text-subtle">(optional, not set)</span>}
                </span>
                <Link href={`?step=${back}`} className="btn-quiet btn-sm">
                  Change
                </Link>
              </li>
            ))}
          </ul>
          {merchant.status === "draft" ? (
            <ActivateButton />
          ) : (
            <p className="notice notice-success">
              <Check aria-hidden size={16} className="mt-0.5 shrink-0" />
              <span>
                Your shop is {merchant.status === "active" ? "open" : "suspended"}.{" "}
                <Link href="/dashboard" className="font-medium underline">
                  Go to the dashboard
                </Link>
              </span>
            </p>
          )}
          {(outlets ?? 0) === 0 && <p className="text-sm text-danger">Open at least one outlet before taking sales.</p>}
        </div>
      );
    }
  }

  const current = STEPS[step - 1];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <p className="text-sm text-subtle">
          Step {step} of {STEPS.length}
        </p>
        <h1 className="page-title">{current.title}</h1>
        <p className="mt-1 text-sm text-muted">{current.lead}</p>
      </div>

      <nav aria-label="Setup steps">
        <ol className="flex flex-wrap gap-2 text-sm">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const here = n === step;
            const label = (
              <>
                <span className="figure">{n}</span> {s.title}
              </>
            );
            return (
              <li key={s.title}>
                {merchant && n > 1 ? (
                  <Link
                    href={`?step=${n}`}
                    aria-current={here ? "step" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ring-1 ${here ? "bg-accent text-white ring-accent" : "ring-line text-muted hover:bg-surface-muted"}`}
                  >
                    {label}
                  </Link>
                ) : (
                  <span
                    aria-current={here ? "step" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ring-1 ${here ? "bg-accent text-white ring-accent" : "ring-line text-subtle"}`}
                  >
                    {merchant && n === 1 ? <Check aria-hidden size={14} /> : null}
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <section className="panel panel-pad">{body}</section>

      {merchant && (
        <div className="flex items-center justify-between gap-3">
          {step > 2 ? (
            <Link href={`?step=${step - 1}`} className="btn-quiet">
              Back
            </Link>
          ) : (
            <span />
          )}
          {step < STEPS.length ? (
            <Link href={`?step=${step + 1}`} className="btn">
              {step === 1 ? "Continue" : "Next"}
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}
