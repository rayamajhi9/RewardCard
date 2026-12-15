import { requireMember, unreadCount } from "@/lib/member";
import { MemberShell } from "../member-shell";
import PrefsForm from "./prefs-form";

export default async function Settings({ params }: PageProps<"/m/[slug]/settings">) {
  const { slug } = await params;
  const { merchant, membership, me, user } = await requireMember(slug);
  const unread = await unreadCount(membership.id);
  return (
    <MemberShell name={merchant.name} slug={slug} active="/settings" unread={unread}>
      <section className="card">
        <h1 className="mb-1 font-semibold">Settings</h1>
        <p className="mb-4 text-xs text-stone-500">Signed in as {user.email}</p>
        <PrefsForm
          slug={slug}
          name={me?.name ?? ""}
          marketing={membership.marketing_opt_in}
          leaderboard={membership.show_on_leaderboard}
        />
      </section>
    </MemberShell>
  );
}
