"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MERCHANT_COOKIE, getStaffMerchant } from "@/lib/session";

// Switch the dashboard to another shop this person works at.
export async function switchMerchant(formData: FormData) {
  const id = String(formData.get("merchant") ?? "");
  const { merchants } = await getStaffMerchant();
  if (merchants.some((m) => m.id === id)) {
    (await cookies()).set(MERCHANT_COOKIE, id, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  }
  redirect("/dashboard");
}
