import { Megaphone } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionButton } from "@/components/ui/confirm-action";
import OfferDialog from "./offer-form";
import { endOffer } from "./actions";

export const metadata = { title: "Offers" };

type Offer = { id: string; title: string; body: string | null; show_popup: boolean; starts_at: string; ends_at: string };

const BADGE = { Live: "badge-success", Scheduled: "badge-accent", Ended: "badge-neutral" } as const;

// read the clock outside render-time purity checks
function nowMs() {
  return Date.now();
}

export default async function OffersPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const { data, error } = await supabase
    .from("offers")
    .select("id, title, body, show_popup, starts_at, ends_at")
    .eq("merchant_id", merchant.id)
    .order("starts_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  const offers = (data ?? []) as Offer[];
  const now = nowMs();
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: merchant.timezone });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: merchant.timezone }).format(new Date());
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: "Program" }, { label: "Offers" }]}
        title="Offers"
        description="Offers show on every member's card while they run, and a copy lands in each member's inbox when you publish."
        actions={offers.length > 0 && <OfferDialog today={today} />}
      />
      <section className="panel overflow-hidden" aria-label="Offers">
        {offers.length === 0 ? (
          <EmptyState icon={Megaphone} title="No offers yet" action={<OfferDialog today={today} first />}>
            Tell members about a deal, a new item or a festival discount.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Offer</th>
                  <th scope="col">Runs</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {offers.map((o) => {
                  const s = new Date(o.starts_at).getTime();
                  const e = new Date(o.ends_at).getTime();
                  const status = e <= now ? "Ended" : s > now ? "Scheduled" : "Live";
                  return (
                    <tr key={o.id} className={status === "Ended" ? "text-subtle" : ""}>
                      <td className="cell-lead">
                        <div className="font-medium text-ink">{o.title}</div>
                        {o.body && <div className="line-clamp-2 max-w-md text-xs text-subtle">{o.body}</div>}
                        {o.show_popup && <div className="mt-1 text-xs text-muted">Shown as a pop-up</div>}
                      </td>
                      <td data-label="Runs" className="whitespace-nowrap">
                        {day.format(new Date(o.starts_at))} to {day.format(new Date(o.ends_at))}
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${BADGE[status]}`}>{status}</span>
                      </td>
                      <td className="cell-actions">
                        {status !== "Ended" && (
                          <div className="flex md:justify-end">
                            <ActionButton
                              action={endOffer}
                              fields={{ id: o.id }}
                              label="End now"
                              pendingLabel="Ending…"
                              success={`${o.title} has ended.`}
                              confirm={{
                                title: `End ${o.title}?`,
                                body: "It disappears from members' cards straight away. Messages already in their inbox stay.",
                                confirmLabel: "End offer",
                                danger: true,
                              }}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
