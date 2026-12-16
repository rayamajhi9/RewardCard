import { getMemberContext } from "@/lib/member";
import { brandStyle } from "@/lib/brand";
import { Shell } from "./member-shell";

// The shop's colour on all of its customer pages, and a holding page while the
// shop is still being set up (staff and existing members still get through).
export default async function MemberLayout({ children, params }: LayoutProps<"/m/[slug]">) {
  const { slug } = await params;
  const { merchant, staff, membership } = await getMemberContext(slug);
  const blocked = merchant.status === "draft" && !staff && !membership;
  return (
    <div style={brandStyle(merchant.brand_color)}>
      {blocked ? (
        <Shell name={merchant.name} logo={merchant.logo_url}>
          <div className="panel flex flex-col items-center gap-3 px-6 py-8 text-center">
            <h1 className="text-xl font-semibold">{merchant.name} rewards are coming soon</h1>
            <p className="text-sm text-muted">The shop is still setting up its programme. Check back shortly.</p>
          </div>
        </Shell>
      ) : (
        <>
          {merchant.status === "suspended" && (
            <p role="status" className="notice notice-warning mx-auto mt-3 max-w-md">
              This programme is paused. You can still see your points.
            </p>
          )}
          {children}
        </>
      )}
    </div>
  );
}
