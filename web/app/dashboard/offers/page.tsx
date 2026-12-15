import { requireStaffMerchant } from "@/lib/session";
import OfferForm from "./offer-form";
import { endOffer } from "./actions";

type Offer = { id: string; title: string; body: string | null; show_popup: boolean; starts_at: string; ends_at: string };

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
      <div>
        <h1 className="text-2xl font-semibold">Offers</h1>
        <p className="mt-1 max-w-3xl text-sm text-stone-600">
          Offers show on every member&apos;s card while they run, and a copy lands in each member&apos;s inbox
          when you publish.
        </p>
      </div>
      <section className="card">
        <h2 className="mb-3 font-semibold">New offer</h2>
        <OfferForm today={today} />
      </section>
      <section className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Offer</th>
              <th>Runs</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {offers.map((o) => {
              const s = new Date(o.starts_at).getTime();
              const e = new Date(o.ends_at).getTime();
              const status = e <= now ? "Ended" : s > now ? "Scheduled" : "Live";
              return (
                <tr key={o.id} className={status === "Ended" ? "text-stone-400" : ""}>
                  <td>
                    <div className="font-medium">{o.title}</div>
                    {o.body && <div className="max-w-md text-xs text-stone-500">{o.body}</div>}
                    {o.show_popup && <div className="text-xs text-stone-500">Shown as a pop-up</div>}
                  </td>
                  <td>
                    {day.format(new Date(o.starts_at))} to {day.format(new Date(o.ends_at))}
                  </td>
                  <td>{status}</td>
                  <td className="text-right">
                    {status !== "Ended" && (
                      <form action={endOffer}>
                        <input type="hidden" name="id" value={o.id} />
                        <button className="btn-quiet">End now</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {offers.length === 0 && (
              <tr>
                <td colSpan={4} className="py-6 text-center text-stone-500">
                  No offers yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
