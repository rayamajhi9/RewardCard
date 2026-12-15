import { requireMember } from "@/lib/member";
import { MemberShell } from "../member-shell";
import MarkRead from "./mark-read";

type Note = { id: string; kind: string; title: string; body: string; read_at: string | null; created_at: string };

export default async function Inbox({ params }: PageProps<"/m/[slug]/inbox">) {
  const { slug } = await params;
  const { supabase, merchant, membership } = await requireMember(slug);
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, title, body, read_at, created_at")
    .eq("membership_id", membership.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const notes = (data ?? []) as Note[];
  const unread = notes.filter((n) => !n.read_at).length;
  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: merchant.timezone });
  return (
    <MemberShell name={merchant.name} slug={slug} active="/inbox" unread={unread}>
      <MarkRead slug={slug} unread={unread} />
      <section className="card p-0">
        <h1 className="px-5 pt-4 font-semibold">Inbox</h1>
        <ul className="mt-2 divide-y divide-stone-100">
          {notes.map((n) => (
            <li key={n.id} className="flex gap-3 px-5 py-3">
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-red-600"}`}
                aria-label={n.read_at ? undefined : "New"}
              />
              <div className="min-w-0">
                <p className="font-medium">{n.title}</p>
                <p className="whitespace-pre-line break-words text-sm text-stone-600">{n.body}</p>
                <p className="mt-1 text-xs text-stone-500">{when.format(new Date(n.created_at))}</p>
              </div>
            </li>
          ))}
          {notes.length === 0 && <li className="px-5 py-6 text-center text-sm text-stone-500">Nothing here yet.</li>}
        </ul>
      </section>
    </MemberShell>
  );
}
