import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { MerchantSettings } from "./forms";

// Shop settings for the Settings page and the onboarding wizard. The legal name
// and contact details aren't readable from the public shop row, so they come
// from merchant_private(), which only owners and admins may call.
export async function loadMerchantSettings(
  supabase: Awaited<ReturnType<typeof createClient>>,
  merchantId: string,
): Promise<MerchantSettings> {
  const [pub, priv] = await Promise.all([
    supabase
      .from("merchants")
      .select("name, country, brand_color, logo_url, card_name, default_language, max_redeem_pct, reward_value_loss, listed")
      .eq("id", merchantId)
      .single(),
    supabase.rpc("merchant_private", { p_merchant: merchantId }).single(),
  ]);
  if (pub.error) throw pub.error;
  if (priv.error) throw priv.error;
  return { ...pub.data, ...(priv.data as object) } as MerchantSettings;
}
