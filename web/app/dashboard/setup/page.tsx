import { redirect } from "next/navigation";
import { getStaffMerchant } from "@/lib/session";
import SetupForm from "./setup-form";

export default async function SetupPage() {
  const { merchant } = await getStaffMerchant();
  if (merchant) redirect("/dashboard");
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-semibold">Set up your business</h1>
      <p className="mt-2 text-sm text-stone-600">
        We&apos;ll create your program with the default rules from the LoyaltyPulse prototype. You can change them
        any time.
      </p>
      <SetupForm />
    </div>
  );
}
