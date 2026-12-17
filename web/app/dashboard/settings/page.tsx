import { redirect } from "next/navigation";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { COUNTRIES, countryName } from "@/lib/brand";
import { PageHeader } from "@/components/ui/page-header";
import { ActivateButton, BrandingForm, DirectoryForm, ProfileForm, ProgrammeForm } from "./forms";
import { loadMerchantSettings } from "./load";
import { NetworkForm, type NetworkOptions } from "./network-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "settings")) redirect("/dashboard");
  const [m, net] = await Promise.all([
    loadMerchantSettings(supabase, merchant.id),
    supabase.rpc("network_options", { p_merchant: merchant.id }),
  ]);
  if (net.error) throw net.error;
  const countries = COUNTRIES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="Your business details, how your customer card looks, and programme limits." />

      {merchant.status !== "active" && (
        <section className="panel" aria-labelledby="status-h">
          <div className="panel-head">
            <h2 id="status-h" className="panel-title">
              {merchant.status === "draft" ? "Your shop is not open yet" : "Your shop is suspended"}
            </h2>
          </div>
          <div className="panel-pad flex flex-col gap-3 text-sm text-muted">
            {merchant.status === "draft" ? (
              <>
                <p>
                  Staff can try the till, but customers can&apos;t join from your customer page until you open the shop.
                </p>
                <ActivateButton />
              </>
            ) : (
              <p>Sales and new members are paused. Your data is safe. Contact RewardCard support to reopen.</p>
            )}
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="profile-h">
        <div className="panel-head">
          <h2 id="profile-h" className="panel-title">Business details</h2>
        </div>
        <div className="panel-pad">
          <ProfileForm m={m} countries={countries} />
          <dl className="mt-5 grid gap-3 border-t border-line pt-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-subtle">Customer page</dt>
              <dd className="font-medium">/m/{merchant.slug}</dd>
            </div>
            <div>
              <dt className="text-subtle">Currency</dt>
              <dd className="font-medium">{merchant.currency}</dd>
            </div>
            <div>
              <dt className="text-subtle">Time zone</dt>
              <dd className="font-medium">{merchant.timezone}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-subtle">The link and currency are fixed once a shop has customers and bills.</p>
        </div>
      </section>

      <section className="panel" aria-labelledby="brand-h">
        <div className="panel-head">
          <h2 id="brand-h" className="panel-title">Customer card</h2>
        </div>
        <div className="panel-pad">
          <BrandingForm m={m} />
        </div>
      </section>

      <section className="panel" aria-labelledby="dir-h">
        <div className="panel-head">
          <h2 id="dir-h" className="panel-title">Directory</h2>
        </div>
        <div className="panel-pad">
          <DirectoryForm m={m} active={merchant.status === "active"} />
        </div>
      </section>

      <section className="panel" aria-labelledby="net-h">
        <div className="panel-head">
          <h2 id="net-h" className="panel-title">Network</h2>
        </div>
        <div className="panel-pad">
          <NetworkForm options={net.data as NetworkOptions} />
        </div>
      </section>

      <section className="panel" aria-labelledby="prog-h">
        <div className="panel-head">
          <h2 id="prog-h" className="panel-title">Programme limits</h2>
        </div>
        <div className="panel-pad">
          <ProgrammeForm m={m} />
        </div>
      </section>
    </div>
  );
}
