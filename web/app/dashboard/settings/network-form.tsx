"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { applyToNetwork, leaveNetwork, type SaveResult } from "./actions";

export type NetworkOptions = {
  current: { network: string; status: string; reason: string | null; mode: string; network_status: string; problem: string | null } | null;
  last: { network: string; status: string; reason: string | null } | null;
  available: { id: string; name: string; description: string | null; mode: string; shops: number; problem: string | null }[];
};

function Result({ state }: { state: SaveResult }) {
  if (!state) return null;
  return state.error ? <FormMessage tone="error">{state.error}</FormMessage> : <FormMessage tone="success">{state.ok}</FormMessage>;
}

const STATUS_TEXT: Record<string, string> = {
  applied: "Waiting for the network's admins to decide.",
  approved: "Your shop is in this network.",
  suspended: "The network has suspended your shop. Network points don't work at your tills until it is reinstated.",
};

function Apply({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(applyToNetwork, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="network" value={id} />
      <div><SubmitButton pendingLabel="Sending…" className="btn-quiet btn-sm">
        {`Apply to join ${name}`}
      </SubmitButton></div>
      <Result state={state} />
    </form>
  );
}

export function NetworkForm({ options }: { options: NetworkOptions }) {
  const [state, leave] = useActionState(leaveNetwork, null);
  const cur = options.current;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-muted">
        A network lets your customers earn shared network points at your shop and spend them at other shops in the network,
        next to your own points programme. Your own points and rewards don&apos;t change.
      </p>
      {cur ? (
        <div className="flex flex-col gap-2">
          <p><span className="font-medium">{cur.network}</span> · {STATUS_TEXT[cur.status] ?? cur.status}</p>
          {cur.reason && <p className="text-muted">Network&apos;s note: {cur.reason}</p>}
          {cur.problem && <p className="notice notice-warning">{cur.problem}</p>}
          {cur.mode === "pilot" && (
            <p className="text-xs text-subtle">This network is a pilot: no money moves between shops until RewardCard turns on settlement.</p>
          )}
          <form action={leave} className="flex flex-col gap-2">
            <div><SubmitButton pendingLabel="Leaving…" className="btn-quiet btn-sm">
              {cur.status === "applied" ? "Withdraw application" : "Leave the network"}
            </SubmitButton></div>
            <Result state={state} />
          </form>
        </div>
      ) : (
        <>
          {options.last && (options.last.status === "rejected" || options.last.status === "left") && (
            <p className="text-muted">
              {options.last.status === "rejected" ? `${options.last.network} turned down your application` : `You left ${options.last.network}`}
              {options.last.reason ? `: ${options.last.reason}` : "."}
            </p>
          )}
          {options.available.length === 0 ? (
            <p className="text-muted">No network is open to shops in your currency yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {options.available.map((n) => (
                <li key={n.id} className="flex flex-col gap-2 py-3">
                  <p><span className="font-medium">{n.name}</span> · {n.shops} {n.shops === 1 ? "shop" : "shops"}
                    {n.mode === "pilot" && <> <span className="badge badge-warning ml-1">pilot</span></>}</p>
                  {n.description && <p className="text-muted">{n.description}</p>}
                  {n.problem ? <p className="text-subtle">{n.problem}</p> : <Apply id={n.id} name={n.name} />}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
