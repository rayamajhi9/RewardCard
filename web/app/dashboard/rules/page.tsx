import { Trash2 } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { listRules } from "@/lib/members";
import { BASES, DEFAULT_RATE, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints, fromMinor } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { ActionButton } from "@/components/ui/confirm-action";
import RuleDialog, { WelcomeForm } from "./rule-form";
import { removeRule } from "./actions";

export const metadata = { title: "Earning rules" };

export default async function RulesPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const rules = (await listRules(supabase, merchant.id)) as (Rule & { params: Record<string, number> })[];
  const welcome = rules.find((r) => r.kind === "signup");
  const money = (m: number) => formatMoney(m, merchant.currency);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: "Program" }, { label: "Earning rules" }]}
        title="Earning rules"
        description={
          <>
            On every order, the highest row the customer reaches on each ladder adds its points. The lowest redeem rate among
            those rows is what their points are worth (default {DEFAULT_RATE} pts = {money(100)}). Changes apply to new orders
            only; points already given stay.
          </>
        }
      />

      {BASES.map((b, i) => {
        const rows = rules.filter((r) => r.kind === b.kind).sort((x, y) => x.params.min - y.params.min);
        const title = b.title.replace(/^Basis \d+: /, "");
        return (
          <section key={b.kind} className="panel overflow-hidden" aria-labelledby={`basis-${i}`}>
            <div className="panel-head">
              <div>
                <h2 id={`basis-${i}`} className="panel-title">
                  Ladder {i + 1}: {title}
                </h2>
                <p className="text-sm text-muted">{b.help}</p>
              </div>
              <RuleDialog kind={b.kind} title={title} money={b.money} currency={merchant.currency} />
            </div>
            {rows.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted sm:px-5">No rows. This ladder adds no points until you add one.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table table-stack">
                  <thead>
                    <tr>
                      <th scope="col">From</th>
                      <th scope="col" className="num">
                        Points per order
                      </th>
                      <th scope="col">Redeem rate</th>
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, step) => (
                      <tr key={r.id}>
                        <td className="cell-lead">
                          <span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-hover">
                            {step + 1}
                          </span>
                          {b.money ? money(r.params.min) : `${r.params.min} ${r.params.min === 1 ? "visit" : "visits"}`}
                        </td>
                        <td data-label="Points per order" className="num font-semibold">
                          +{formatPoints(r.params.points)}
                        </td>
                        <td data-label="Redeem rate">
                          {r.params.redeem_rate} pts = {money(100)}
                        </td>
                        <td className="cell-actions">
                          <div className="flex gap-2 md:justify-end">
                            <RuleDialog
                              kind={b.kind}
                              title={title}
                              money={b.money}
                              currency={merchant.currency}
                              replaces={r.id}
                              initial={{
                                min: b.money ? String(fromMinor(r.params.min, merchant.currency)) : String(r.params.min),
                                points: String(r.params.points),
                                redeem_rate: String(r.params.redeem_rate),
                              }}
                            />
                            <ActionButton
                              action={removeRule}
                              fields={{ id: r.id }}
                              label="Remove"
                              pendingLabel="Removing…"
                              icon={<Trash2 aria-hidden size={14} />}
                              success="Row removed. New orders no longer use it."
                              confirm={{
                                title: "Remove this row?",
                                body: "New orders stop using it. Points customers already earned from it stay.",
                                confirmLabel: "Remove row",
                                danger: true,
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      <section className="panel" aria-labelledby="welcome-h">
        <div className="panel-head">
          <div>
            <h2 id="welcome-h" className="panel-title">
              Welcome bonus
            </h2>
            <p className="text-sm text-muted">Points a customer gets when they join. 0 turns it off.</p>
          </div>
        </div>
        <div className="panel-pad">
          <WelcomeForm current={welcome?.id ?? ""} points={welcome?.params.points ?? 0} />
        </div>
      </section>
    </div>
  );
}
