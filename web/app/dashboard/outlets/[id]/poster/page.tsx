import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { ActionButton } from "@/components/ui/confirm-action";
import { newCheckinCode } from "../../actions";
import PrintButton from "./print-button";

export const metadata = { title: "Check-in poster" };

// SITE_URL when set (production); otherwise the address this page was opened at,
// which is the staff member's own view of their own app.
async function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function PosterPage({ params }: PageProps<"/dashboard/outlets/[id]/poster">) {
  const { id } = await params;
  const { supabase, merchant, role, outletId } = await requireStaffMerchant();
  const manageAll = can(role, "outlets");
  if (!manageAll && !(role === "outlet_manager" && outletId === id)) redirect("/dashboard");
  const { data: outlet, error } = await supabase
    .from("outlets")
    .select("id, name, status, checkin_code")
    .eq("merchant_id", merchant.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!outlet) notFound();
  const url = `${await siteUrl()}/c/${outlet.checkin_code}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  const { data: brand } = await supabase.from("merchants").select("card_name").eq("id", merchant.id).maybeSingle();
  const shop = brand?.card_name || merchant.name;

  return (
    <div className="flex flex-col gap-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Check-in poster: {outlet.name}</h1>
          <p className="text-sm text-muted">
            Print it and put it by the counter. Customers scan it to check in once a day
            {outlet.status !== "active" ? ". This outlet isn't open, so the code won't work until you open it again" : ""}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {manageAll && (
            <ActionButton
              action={newCheckinCode}
              fields={{ outlet: outlet.id }}
              label="Replace code"
              pendingLabel="Replacing…"
              success="New code ready. Print the poster again."
              confirm={{
                title: "Replace this outlet's check-in code?",
                body: "Posters already printed stop working. Use this if a photo of the poster has been shared online.",
                confirmLabel: "Replace code",
                danger: true,
              }}
            />
          )}
          <PrintButton />
        </div>
      </div>
      <section className="panel mx-auto flex w-full max-w-md flex-col items-center gap-5 px-8 py-10 text-center print:border-0 print:shadow-none">
        <p className="text-sm text-muted">{outlet.name}</p>
        <h2 className="text-3xl font-semibold">{shop}</h2>
        <p className="text-lg">Scan to check in and collect your points</p>
        <div
          role="img"
          aria-label={`QR code linking to ${url}`}
          className="w-64 bg-white p-3 text-black [&_svg]:h-auto [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="break-all text-xs text-subtle">{url}</p>
      </section>
    </div>
  );
}
