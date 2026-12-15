import { requireStaffMerchant } from "@/lib/session";
import { listRules } from "@/lib/members";
import { BASES, DEFAULT_RATE, type Rule } from "@/lib/engine";
import { formatMoney, formatPoints } from "@/lib/money";
import RuleForm from "./rule-form";
import { removeRule, saveWelcome } from "./actions";

export default async function RulesPage() {
  const { supabase, merchant } = await requireStaffMerchant();
  const rules = (await listRules(supabase, merchant.id)) as (Rule & { params: Record<string, number> })[];
  const welcome = rules.find((r) => r.kind === "signup");
  const money = (m: number) => formatMoney(m, merchant.currency);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Rules</h1>
        <p className="mt-1 max-w-3xl text-sm text-stone-600">
          On every order, the highest matching row of each basis gives its points. The lowest &quot;points per 1
          unit&quot; among the matched rows is the customer&apos;s redemption rate (default {DEFAULT_RATE}). Changes
          apply to new orders only; past points stay as they were.
        </p>
      </div>
      {BASES.map((b) => {
        const rows = rules.filter((r) => r.kind === b.kind).sort((x, y) => x.params.min - y.params.min);
        return (
          <section key={b.kind} className="card">
            <h2 className="font-semibold">{b.title}</h2>
            <p className="text-sm text-stone-500">{b.help}</p>
            <table className="table mt-3">
              <thead>
                <tr>
                  <th>From</th>
                  <th>Points per order</th>
                  <th>Redeem rate</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{b.money ? money(r.params.min) : `${r.params.min} visits`}</td>
                    <td>{formatPoints(r.params.points)}</td>
                    <td>
                      {r.params.redeem_rate} pts = {money(100)}
                    </td>
                    <td className="flex flex-wrap justify-end gap-2">
                      <RuleForm
                        kind={b.kind}
                        money={b.money}
                        replaces={r.id}
                        label="Edit"
                        initial={{
                          min: b.money ? String(r.params.min / 100) : String(r.params.min),
                          points: String(r.params.points),
                          redeem_rate: String(r.params.redeem_rate),
                        }}
                      />
                      <form action={removeRule}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="btn-quiet">Remove</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3">
              <RuleForm kind={b.kind} money={b.money} label="+ Add row" />
            </div>
          </section>
        );
      })}
      <section className="card">
        <h2 className="font-semibold">Welcome bonus</h2>
        <p className="text-sm text-stone-500">Points a customer gets when they join. 0 turns it off.</p>
        <form action={saveWelcome} className="mt-3 flex items-end gap-2">
          <input type="hidden" name="current" value={welcome?.id ?? ""} />
          <input name="points" defaultValue={welcome?.params.points ?? 0} inputMode="numeric" className="input w-28" />
          <button className="btn">Save</button>
        </form>
      </section>
    </div>
  );
}
