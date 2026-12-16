import { redirect } from "next/navigation";
import { getStaffMerchant } from "@/lib/session";
import SetupForm from "./setup-form";

export const metadata = { title: "Set up your business" };

export default async function SetupPage() {
  const { merchant } = await getStaffMerchant();
  if (merchant) redirect("/dashboard");
  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 pt-4">
      <div>
        <h1 className="page-title">Set up your business</h1>
        <p className="mt-1 text-sm text-muted">
          This creates your loyalty program with sensible starting rules. You can change every rule later.
        </p>
      </div>
      <SetupForm />
    </div>
  );
}
