import { redirect } from "next/navigation";

// Kept so old links keep working: first-run setup now lives in the onboarding wizard.
export default function SetupPage() {
  redirect("/dashboard/onboarding");
}
