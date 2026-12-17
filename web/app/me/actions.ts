"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalisePhone } from "@/lib/phone";
import { requestT } from "@/lib/i18n/server";

export type PhoneLink = { phone: string; code: string; expires: string };
export type PhoneLinkResult = { error?: string; link?: PhoneLink | null } | null;

// The customer asks to link a phone number a shop enrolled them with ("request"),
// or stops a request ("cancel").
export async function phoneLinkAction(prev: PhoneLinkResult, form: FormData): Promise<PhoneLinkResult> {
  const { t } = await requestT({});
  const supabase = await createClient();
  if (form.get("op") === "cancel") {
    const { error } = await supabase.rpc("cancel_phone_link");
    if (error) return { ...prev, error: error.message };
    revalidatePath("/me");
    return { link: null };
  }
  const phone = normalisePhone(String(form.get("phone") ?? "").slice(0, 40), "NP");
  if (!phone) return { link: null, error: t("link.badPhone") };
  const { data, error } = await supabase.rpc("request_phone_link", { p_phone: phone });
  if (error) return { link: null, error: error.message };
  revalidatePath("/me");
  return { link: data as PhoneLink };
}
