import { requireMember, unreadCount } from "@/lib/member";
import { MemberShell } from "../member-shell";
import PrefsForm from "./prefs-form";

export default async function Settings({ params }: PageProps<"/m/[slug]/settings">) {
  const { slug } = await params;
  const { merchant, membership, me, user } = await requireMember(slug);
  const unread = await unreadCount(membership.id);
  return (
    <MemberShell name={merchant.name} logo={merchant.logo_url} slug={slug} active="/settings" unread={unread}>
      <div>
        <h1 className="text-lg font-semibold">Settings</h1>
        <p className="text-sm text-muted">Signed in as {user.email}</p>
      </div>
      <section className="panel p-5" aria-label="Your details and privacy">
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
